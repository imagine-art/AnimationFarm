#!/usr/bin/env python3
"""Finished clips + a voice track -> one 9:16 film with captions and sound.

  python3 tools/finish.py examples/<film>/film.json            -> examples/<film>/out/final.mp4
  python3 tools/finish.py examples/<film>/film.json --half     half size, for a quick look

The clips can come from an AI video model, from a camera, from free footage or from tools/render.mjs. Any size and any
frame rate works. Needs ffmpeg, and Python with numpy and pillow. All settings of film.json: see README.md.
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import sound

FPS = 30
# the normal colour space for phones. Without this some apps show the film too pale or too dark
PHONE = "scale=out_range=tv:out_color_matrix=bt709,format=yuv420p"
TAGS = ["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
FONTS = Path(__file__).resolve().parent / "fonts"

# The colour looks. Every look becomes a colour table (.cube), so you can also use it in another editor.
#   contrast: 1 = none. black / white: where they end up, 0 to 1. shadow / light: tint of the dark and the bright parts.
#   halation: red glow round lights. bloom: soft white glow. grain: 0 to 1. vignette: how much darker the corners get.
LOOKS = {
    "none": {},
    "anime": {"contrast": 1.04, "saturation": 1.1, "shadow": (0.96, 0.95, 1.08), "light": (1.02, 1.0, 0.98), "bloom": 0.12},
    "film": {"contrast": 1.12, "saturation": 0.9, "black": 0.022, "white": 0.965, "shadow": (0.95, 1.0, 1.05), "light": (1.05, 1.0, 0.93), "halation": 0.3, "bloom": 0.1, "grain": 0.3, "vignette": 0.24},
    "gold": {"contrast": 1.14, "saturation": 0.92, "black": 0.018, "white": 0.96, "shadow": (1.0, 0.97, 0.94), "light": (1.1, 1.0, 0.84), "halation": 0.4, "bloom": 0.14, "grain": 0.32, "vignette": 0.3},
    "cold": {"contrast": 1.12, "saturation": 0.72, "black": 0.022, "white": 0.95, "shadow": (0.9, 0.99, 1.1), "light": (0.98, 1.0, 1.02), "halation": 0.22, "bloom": 0.1, "grain": 0.32, "vignette": 0.28},
}
# The caption styles. size is for a film 1080 wide. mark is the colour of *words like this*
CAPTIONS = {
    "anime": {"font": "Gelasio-Italic.ttf", "weight": 600, "size": 76, "ink": "#ffffff", "mark": "#ffdcae", "edge": "#1d1846", "edge_width": 5, "shadow": 0.55},
    "cinema": {"font": "Gelasio.ttf", "weight": 500, "size": 66, "ink": "#ffffff", "mark": "#efc988", "edge": None, "edge_width": 0, "shadow": 0.75},
    "clean": {"font": "Manrope.ttf", "weight": 700, "size": 70, "ink": "#ffffff", "mark": "#f2c879", "edge": None, "edge_width": 0, "shadow": 0.75},
    "paper": {"font": "Gelasio.ttf", "weight": 600, "size": 76, "ink": "#1c2f5c", "mark": "#a8462c", "edge": None, "edge_width": 0, "shadow": 0},
}


def run(args):
    result = subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *map(str, args)], capture_output=True, text=True)
    if result.returncode:
        sys.exit(f"ffmpeg stopped:\n{result.stderr[-1500:]}")


def about(path):
    """Size and length of a clip, read from what ffmpeg prints (many computers have ffmpeg without ffprobe)."""
    text = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path)], capture_output=True, text=True).stderr
    size = re.search(r"Video:.*?(\d{2,5})x(\d{2,5})", text)
    time = re.search(r"Duration: (\d+):(\d+):([\d.]+)", text)
    if not size:
        sys.exit(f"{path} is not a video that ffmpeg can read.")
    seconds = int(time[1]) * 3600 + int(time[2]) * 60 + float(time[3]) if time else 0
    return int(size[1]), int(size[2]), seconds


def write_table(look, path, n=33):
    axis = np.linspace(0, 1, n)
    b, g, r = np.meshgrid(axis, axis, axis, indexing="ij")
    c = np.stack([r, g, b], -1)
    grey = lambda x: (x * (0.2126, 0.7152, 0.0722)).sum(-1, keepdims=True)
    k = look.get("contrast", 1)
    # an S curve through 0.42: darker shadows, and highlights that bend instead of clipping
    curve = lambda x: np.where(x < 0.42, 0.42 * (np.maximum(x, 0) / 0.42) ** k, 1 - 0.58 * (np.clip(1 - x, 0, 1) / 0.58) ** k)
    c = curve(c)
    light = np.clip((grey(c) - 0.12) / 0.7, 0, 1)
    light = light * light * (3 - 2 * light)
    c = c * (np.array(look.get("shadow", (1, 1, 1))) * (1 - light) + np.array(look.get("light", (1, 1, 1))) * light)
    c = grey(c) + (c - grey(c)) * look.get("saturation", 1)
    c = look.get("black", 0) + np.clip(c, 0, 1) * (look.get("white", 1) - look.get("black", 0))
    rows = "\n".join("%.5f %.5f %.5f" % tuple(row) for row in np.clip(c, 0, 1).reshape(-1, 3))
    path.write_text(f"LUT_3D_SIZE {n}\n{rows}\n")


def write_vignette(path, w, h, strength):
    y, x = np.mgrid[0:h, 0:w]
    d = np.hypot((x / w - 0.5) * (w / h) ** 0.5, (y / h - 0.5) * (h / w) ** 0.5) / 0.71
    k = np.clip((d - 0.35) / 0.75, 0, 1)
    shade = 1 - strength * k * k * (3 - 2 * k)
    shade += np.random.default_rng(1).uniform(-0.5, 0.5, shade.shape) / 255  # hides steps in dark corners
    Image.fromarray(np.uint8(np.clip(shade * 255, 0, 255))).convert("RGB").save(path)


def window(film, w, h):
    """Where the picture goes in the frame: x, y, width, height."""
    frame = film.get("frame", "full")
    if frame == "bars":  # black above and below. ratio is width : height of the picture
        height = min(h, round(w / film.get("ratio", 0.72) / 2) * 2)
        return 0, round((h - height) * film.get("height", 0.46) / 2) * 2, w, height
    if frame == "paper":  # a picture on cream paper with a big title above it
        return round(w * 0.075), round(h * 0.33), round(w * 0.85 / 2) * 2, round(h * 0.5 / 2) * 2
    return 0, 0, w, h


def make_shot(film, shot, base, out, size, extra):
    """One clip: cut, fill the window, creep, colour, glow, vignette, grain."""
    w, h = size
    look = {**LOOKS[shot.get("look", film.get("look", "none"))], **film.get("effects", {}), **shot.get("effects", {})}
    clip = (base / shot["clip"]).resolve()
    cw, ch, length = about(clip)
    speed = shot.get("speed", 1)
    need = shot["seconds"] + extra
    have = (length - shot.get("from", 0)) / speed
    if have < need - 0.05:
        print(f"  note: {clip.name} has {have:.1f} s, the shot needs {need:.1f} s. The last picture stays still.")
    if min(cw / w, ch / h) < 0.6:
        print(f"  note: {clip.name} is small ({cw}x{ch}). It will look soft.")
    fx, fy = shot.get("focus", (0.5, 0.5))  # which part to keep when the clip is wider or taller than the window
    z0, z1 = shot.get("push", (1, 1))  # 1.00 to 1.05 = a slow creep towards the focus
    frames = max(1, round(need * FPS))
    z = f"({z0}+({z1 - z0})*min(on/{frames},1))"
    left, top = f"W*{fx}*(1-1/{z})", f"H*{fy}*(1-1/{z})"
    steps = [f"[0:v]setpts=(PTS-STARTPTS)/{speed},fps={FPS},tpad=stop_mode=clone:stop_duration={need:.3f},trim=duration={need:.3f}",
             f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos", f"crop={w}:{h}:(iw-{w})*{fx}:(ih-{h})*{fy}", "setsar=1", "format=yuv444p"]
    if (z0, z1) != (1, 1):  # perspective moves in parts of a pixel, zoompan would shake
        steps.append(f"perspective=x0='{left}':y0='{top}':x1='{left}+W/{z}':y1='{top}':x2='{left}':y2='{top}+H/{z}':x3='{left}+W/{z}':y3='{top}+H/{z}':interpolation=cubic:sense=source:eval=frame")
    steps.append("format=gbrp")
    if look:
        write_table(look, out.with_suffix(".cube"))
        steps.append(f"lut3d=file='{out.with_suffix('.cube').name}':interp=tetrahedral")
    graph, inputs, last = ",".join(steps), ["-ss", shot.get("from", 0), "-i", clip], "a"
    graph += "[a]"
    for name, amount, sigma, tint in (("halation", look.get("halation", 0), 7, "rr=1:gg=0.28:bb=0.08"), ("bloom", look.get("bloom", 0), 20, "rr=1:gg=1:bb=1")):
        if amount:  # keep only the lights, blur them at a quarter of the size, add them back with "screen"
            graph += (f";[{last}]split[{name}1][{name}2];[{name}2]scale={w // 4}:{h // 4},colorlevels=rimin=0.62:gimin=0.62:bimin=0.62,gblur=sigma={sigma * w / 1080:.2f},"
                      f"colorchannelmixer={tint},scale={w}:{h}:flags=bicubic,format=gbrp[{name}3];[{name}1][{name}3]blend=all_mode=screen:all_opacity={amount}[{name}]")
            last = name
    if look.get("vignette"):
        shade = out.with_suffix(".shade.png")
        write_vignette(shade, w, h, look["vignette"])
        inputs += ["-i", shade]
        graph += f";[1:v]format=gbrp[shade];[{last}][shade]blend=all_mode=multiply[dark]"
        last = "dark"
    if look.get("grain"):  # grey noise, slightly blurred, strongest in the middle tones
        graph += (f";color=c=gray:s={w}x{h}:r={FPS}:d={need:.3f},format=gray,noise=alls={round(look['grain'] * 62)}:allf=t,gblur=sigma=0.55,format=gbrp[grain];"
                  f"[{last}][grain]blend=all_mode=softlight:shortest=1[rough]")
        last = "rough"
    x, y, _, _ = window(film, *film["_size"])
    paper = film.get("frame") == "paper"
    if (w, h) != film["_size"]:
        W, H = film["_size"]
        graph += f";[{last}]pad={W}:{H}:{x}:{y}:color={'0xf3ebdd' if paper else 'black'}[wide]"
        last = "wide"
    graph += f";[{last}]trim=end_frame={frames},setpts=N/{FPS}/TB,{PHONE}[v]"
    result = subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *map(str, inputs), "-filter_complex", graph, "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "11", *TAGS, "-r", str(FPS), out.name], cwd=out.parent, capture_output=True, text=True)
    if result.returncode:
        sys.exit(f"ffmpeg stopped at {clip.name}:\n{result.stderr[-1500:]}")


def caption_font(style, scale):
    font = ImageFont.truetype(str(FONTS / style["font"]), round(style["size"] * scale))
    try:
        font.set_variation_by_axes([style["weight"]])
    except (OSError, AttributeError):
        pass  # an old Pillow draws the normal weight
    return font


def layout(text, font, room):
    """Breaks a caption into rows of nearly the same length. Returns rows of (word, is it marked)."""
    words, marked, glued = [], False, False
    for piece in re.split(r"(\*)", text):
        if piece == "*":
            marked = not marked
            continue
        for i, w in enumerate(piece.split()):
            # In "*word*," the comma belongs to the word, with no space between them
            if glued and i == 0 and not piece[0].isspace():
                words[-1] = (words[-1][0] + w, words[-1][1] or marked)
            else:
                words.append((w, marked))
        if piece:
            glued = bool(words) and not piece[-1].isspace()

    def fill(limit):
        rows, row = [], []
        for word in words:
            if row and font.getlength(" ".join(w for w, _ in row + [word])) > limit:
                rows.append(row)
                row = []
            row.append(word)
        return rows + ([row] if row else [])

    count = len(fill(room))
    if count > 1:  # the narrowest limit that needs no extra row: no single word is left alone
        for limit in np.linspace(room * 0.4, room, 40):
            if len(fill(limit)) == count:
                return fill(limit)
    return fill(room)


def draw_captions(film, captions, folder, size):
    """One picture for each caption. Captions of the same shot stand under each other, so the first one can stay."""
    w, h = size
    settings = film.get("captions", {})
    style = {**CAPTIONS[settings.get("style", "cinema")], **settings.get("custom", {})}
    place = settings.get("place", "low")
    scale = w / 1080
    room = w * 0.84
    pictures = []
    for shot in sorted({c["shot"] for c in captions}):
        group = [c for c in captions if c["shot"] == shot]
        spot = film["shots"][shot - 1].get("place", place)
        look = dict(style)
        full_size = look["size"]
        while True:  # letters may get up to 15% smaller to keep a caption in one row, and more when there are over 4 rows
            font = caption_font(look, scale)
            rows = [layout(c["text"], font, room) for c in group]
            count = sum(map(len, rows))
            if count == len(group) or look["size"] < full_size * (0.85 if count <= 4 else 0.6):
                break
            look["size"] -= 2
        if count > len(group) and count <= 4:  # it does not fit in one row anyway, so use the full size
            look["size"] = full_size
            font = caption_font(look, scale)
            rows = [layout(c["text"], font, room) for c in group]
        step = look["size"] * 1.22 * scale
        tall = step * sum(map(len, rows))
        # free zones on a phone: the app covers the top 10%, the bottom 20% and a strip on the right
        x, y, pw, ph = window(film, w, h)
        top = {"sky": 0.135 * h, "top-left": 0.15 * h, "middle": (h - tall) / 2, "low": 0.775 * h - tall, "bar": y + ph + 0.022 * h, "title": 0.115 * h}[spot]
        if spot == "bar" and top + tall > 0.8 * h:
            print("  note: the caption in the lower bar reaches the zone that the app covers. Use fewer words or set \"height\" lower.")
        for caption, lines in zip(group, rows):
            words = Image.new("L", (w, h), 0)
            marks = Image.new("L", (w, h), 0)
            for line in lines:
                full = font.getlength(" ".join(t for t, _ in line))
                left = 0.075 * w if spot in ("top-left", "title") else (w - full) / 2
                for i, (text, marked) in enumerate(line):
                    at = left + font.getlength(" ".join(t for t, _ in line[:i]) + (" " if i else ""))
                    ImageDraw.Draw(marks if marked else words).text((at, top), text, font=font, fill=255)
                top += step
            both = Image.fromarray(np.maximum(np.asarray(words), np.asarray(marks)))
            layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            if look["shadow"]:
                soft = both.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(13 * scale))
                strength = np.clip(np.asarray(soft, np.float32) * 1.5, 0, 255) * look["shadow"]
                layer.paste((0, 0, 0), (0, 0), Image.fromarray(np.uint8(strength)))
            if look["edge"]:
                edge = both.filter(ImageFilter.MaxFilter(max(3, round(look["edge_width"] * scale) * 2 + 1))).filter(ImageFilter.GaussianBlur(0.9))
                layer = Image.alpha_composite(layer, colour_layer(look["edge"], edge))
            layer = Image.alpha_composite(layer, colour_layer(look["ink"], words))
            layer = Image.alpha_composite(layer, colour_layer(look["mark"], marks))
            path = folder / f"caption-{len(pictures) + 1:02d}.png"
            layer.save(path)
            pictures.append(path)
    return pictures


def colour_layer(colour, mask):
    layer = Image.new("RGBA", mask.size, colour)
    layer.putalpha(mask)
    return layer


def read_sound(path):
    raw = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(sound.RATE), "-"], capture_output=True)
    if raw.returncode or not raw.stdout:
        sys.exit(f"ffmpeg cannot read the sound {path}\n{raw.stderr.decode(errors='replace')[-1500:]}")
    return np.frombuffer(raw.stdout, np.float32).reshape(-1, 2).T.astype(np.float64)


def mix(film, base, out, total):
    """Voice in front, sounds and music behind it. They go down by 7 dB while somebody speaks."""
    n = int(total * sound.RATE)
    track = np.zeros((2, n))
    for i, item in enumerate(film.get("sound", [])):
        start = item.get("from", 0)
        seconds = min(item.get("seconds", total), total - start)
        if "file" in item:
            piece = read_sound(base / item["file"])[:, : int(seconds * sound.RATE)]
        else:
            options = {k: item[k] for k in ("mood", "beat", "every", "note") if k in item}
            piece = sound.KINDS[item["kind"]](seconds, np.random.default_rng(i + 7), **options)
        m = piece.shape[1]
        level = np.sqrt((piece**2).mean()) or 1
        fade = min(item.get("fade", 0.8), seconds / 2) * sound.RATE
        k = np.clip(np.minimum(np.arange(m), m - np.arange(m)) / max(fade, 1), 0, 1)
        a = int(start * sound.RATE)
        track[:, a : a + m] += (piece / level * 10 ** (item.get("level", -32) / 20) * np.sin(k * np.pi / 2))[:, : n - a]
    voice_file = base / film.get("voice", {}).get("file", "out/voice.wav")
    if voice_file.exists():
        voice = read_sound(voice_file)[:, :n]
        voice = np.pad(voice, ((0, 0), (0, n - voice.shape[1])))
        loud = np.abs(voice[0]) > 0.01
        speaking = np.sqrt((voice[0][loud] ** 2).mean()) if loud.any() else 1
        voice *= 10 ** (-18 / 20) / speaking
        # the envelope of the voice: quick to open (60 ms), slow to close (500 ms)
        block = sound.RATE // 100
        level = np.abs(voice[0][: n // block * block]).reshape(-1, block).max(1)
        env, value = np.zeros(len(level)), 0.0
        for i, v in enumerate(level > 0.02):
            value += ((1.0 if v else 0.0) - value) * (0.16 if v else 0.02)
            env[i] = value
        duck = 10 ** (-7 / 20 * np.interp(np.arange(n) / block, np.arange(len(env)), env))
        track = track * duck + voice
    elif "file" in film.get("voice", {}):
        sys.exit(f"There is no voice file {voice_file}")
    else:
        print(f"  note: no voice at {voice_file.name}, so the film has sound but no voice.")
    end = int(min(0.7, total / 4) * sound.RATE)
    track[:, -end:] *= np.cos(np.linspace(0, np.pi / 2, end))
    peak = np.abs(track).max()
    raw = out / "mix.wav"
    sound.write(raw, track / peak * 0.7 if peak else track)
    return raw


def loudness(raw):
    """Phones and apps expect about -14 LUFS. ffmpeg measures first, then sets the level once for the whole film."""
    goal = "I=-14:TP=-1.5:LRA=11"
    text = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(raw), "-af", f"loudnorm={goal}:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
    found = json.loads(text[text.rindex("{") : text.rindex("}") + 1])
    if found["input_i"] == "-inf":
        return "anull"
    return f"loudnorm={goal}:measured_I={found['input_i']}:measured_TP={found['input_tp']}:measured_LRA={found['input_lra']}:measured_thresh={found['input_thresh']}:offset={found['target_offset']}:linear=true"


def main():
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("film")
    args.add_argument("--half", action="store_true")
    args.add_argument("--out")
    args = args.parse_args()
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is missing. Mac: brew install ffmpeg. Windows: winget install ffmpeg. Linux: apt install ffmpeg.")
    path = Path(args.film).resolve()
    base = path.parent
    film = json.loads(path.read_text(encoding="utf-8"))
    out = base / "out"
    work = out / "work"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    W, H = (540, 960) if args.half else (1080, 1920)
    film["_size"] = (W, H)
    shots = film["shots"]
    x, y, w, h = window(film, W, H)
    total = sum(s["seconds"] for s in shots)

    # 1. every shot alone. A shot that melts into the next one gets a little more picture at its end
    for i, shot in enumerate(shots):
        after = shots[i + 1].get("dissolve", 0) if i + 1 < len(shots) else 0
        print(f"shot {i + 1} of {len(shots)}: {shot['clip']}")
        make_shot(film, shot, base, work / f"shot-{i + 1:02d}.mp4", (w, h), after)

    # 2. captions: the times come from voice.json, or from "words" in film.json when you recorded the voice yourself
    timing = base / "out" / "voice.json"
    captions = film.get("words") or (json.loads(timing.read_text(encoding="utf-8"))["captions"] if timing.exists() else [])
    pictures = draw_captions(film, captions, work, (W, H)) if captions else []

    # 3. sound
    raw = mix(film, base, work, total)

    # 4. all together
    inputs, graph, last = [], [], "0:v"
    for i in range(len(shots)):
        inputs += ["-i", work / f"shot-{i + 1:02d}.mp4"]
    start = shots[0]["seconds"]
    for i, shot in enumerate(shots[1:], 1):
        melt = shot.get("dissolve", 0)
        if melt:
            graph.append(f"[{last}]settb=1/{FPS}[p{i}];[{i}:v]settb=1/{FPS}[q{i}];[p{i}][q{i}]xfade=transition=fade:duration={melt}:offset={start:.3f}[j{i}]")
        else:
            graph.append(f"[{last}][{i}:v]concat=n=2:v=1:a=0,settb=1/{FPS}[j{i}]")
        last = f"j{i}"
        start += shot["seconds"]
    ends = np.cumsum([s["seconds"] for s in shots])
    for i, (caption, picture) in enumerate(zip(captions, pictures)):
        # the captions of one shot leave together, and those of the last shot stay to the end
        same = [c for c in captions if c["shot"] == caption["shot"]]
        leave = ends[caption["shot"] - 1] - 0.12
        a = max(0, caption["start"] - 0.08)
        b = leave if caption["shot"] == len(shots) else min(leave, same[-1]["end"] + film.get("captions", {}).get("stay", 1.8))
        inputs += ["-loop", "1", "-t", f"{b - a:.3f}", "-r", FPS, "-i", picture]
        k = len(shots) + i
        graph.append(f"[{k}:v]format=rgba,fade=in:st=0:d=0.22:alpha=1,fade=out:st={b - a - 0.25:.3f}:d=0.25:alpha=1,setpts=PTS+{a:.3f}/TB[c{i}];[{last}][c{i}]overlay=eof_action=pass:format=auto[o{i}]")
        last = f"o{i}"
        speed = len(caption["text"].replace("*", "")) / max(0.1, b - a)
        if speed > 17:
            print(f"  note: \"{caption['text']}\" is on screen for {b - a:.1f} s. That is too short to read. Give the shot more time.")
    fade = film.get("fade_out", 0.4)
    graph.append(f"[{last}]fade=in:st=0:d={film.get('fade_in', 0)},fade=out:st={total - fade:.3f}:d={fade},{PHONE}[v]" if film.get("fade_in") else f"[{last}]fade=out:st={total - fade:.3f}:d={fade},{PHONE}[v]")
    final = Path(args.out).resolve() if args.out else out / ("half.mp4" if args.half else "final.mp4")
    run([*inputs, "-i", raw, "-filter_complex", ";".join(graph), "-map", "[v]", "-map", f"{len(shots) + len(pictures)}:a", "-af", loudness(raw), "-t", f"{total:.3f}", "-r", FPS, "-c:v", "libx264", "-preset", "medium", "-crf", "17", *TAGS,
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-metadata", f"title={film.get('title', '')}", final])
    size = about(final)
    print(f"{final}\n{size[0]}x{size[1]}, {size[2]:.1f} s, {FPS} fps, {final.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
