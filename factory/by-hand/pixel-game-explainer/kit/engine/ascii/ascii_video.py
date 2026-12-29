#!/usr/bin/env python3
"""ASCII videos: a picture made of letters on top, the code that makes it below. Needs numpy, Pillow and ffmpeg.

    python3 ascii_video.py scene.py --seconds 12 --out rain.mp4 [--sound rain.wav] [--sheet 1,5,9]

A scene file has draw(page, t), and may have TITLE and status(t). The picture has 135 x 162 cells of 8 x 8 pixels (1080 x 1296).
Below it the code window (1080 x 624) scrolls through the scene file itself, so what you see is what runs.
Every cell has one letter, one colour, and a dark version of the colour behind it. The letters: Press Start 2P at 8 px, which is its own size.
"""
import argparse
import importlib.util
import io
import keyword
import os
import subprocess
import tokenize

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, '..', 'fonts')
W, H, CELL, COLS, ROWS, PANEL, FPS = 1080, 1920, 8, 135, 162, 624, 30
RAMP = ' .:-=+*#%@'          # from empty to full (paulbourke.net/dataformats/asciiart)
DARK = 0.45                  # how much of the colour stays behind the letter


def atlas():
    font = ImageFont.truetype(os.path.join(FONTS, 'PressStart2P-Regular.ttf'), CELL)
    out = np.zeros((128, CELL, CELL), np.float32)
    for c in range(33, 127):
        im = Image.new('L', (CELL, CELL))
        d = ImageDraw.Draw(im)
        d.fontmode = '1'
        d.text((0, 0), chr(c), fill=255, font=font)
        out[c] = np.asarray(im) / 255.0
    return out


class Page:
    """The grid. x goes right (0 to 134), y goes down (0 to 161). X and Y hold the place of every cell."""

    def __init__(self):
        self.Y, self.X = np.mgrid[0:ROWS, 0:COLS].astype(np.float32)
        self.ch = np.zeros((ROWS, COLS), np.uint8)
        self.rgb = np.zeros((ROWS, COLS, 3), np.float32)

    def paint(self, mask, colour, letters=None, value=None):
        """Colour (and letters) for all cells in mask. colour: (r, g, b) 0 to 1, or a grid of colours. value 0 to 1 picks a letter from `letters`."""
        c = np.broadcast_to(np.asarray(colour, np.float32), self.rgb.shape)
        self.rgb[mask] = c[mask]
        if letters is not None:
            table = np.frombuffer(letters.encode('ascii'), np.uint8)
            v = np.zeros(mask.shape) if value is None else np.broadcast_to(value, mask.shape)
            self.ch[mask] = table[np.clip((v * len(table)).astype(int), 0, len(table) - 1)][mask]

    def light(self, amount, colour):
        """Adds light: amount is a grid of 0 to 1."""
        self.rgb += amount[..., None] * np.asarray(colour, np.float32)

    def put(self, x, y, letter, colour):
        """Single letters at many places. x and y may be arrays."""
        x, y = np.round(x).astype(int), np.round(y).astype(int)
        ok = (x >= 0) & (x < COLS) & (y >= 0) & (y < ROWS)
        self.ch[y[ok], x[ok]] = ord(letter)
        self.rgb[y[ok], x[ok]] = np.asarray(colour, np.float32)

    def text(self, x, y, s, colour):
        for i, c in enumerate(s):
            if 0 <= x + i < COLS:
                self.ch[y, x + i] = ord(c)
                self.rgb[y, x + i] = colour

    def sprite(self, x, y, rows, colours):
        """A drawing typed as text. colours maps a letter to a colour. A space is empty."""
        for j, row in enumerate(rows):
            for i, c in enumerate(row):
                if c != ' ' and 0 <= x + i < COLS and 0 <= y + j < ROWS:
                    self.ch[y + j, x + i] = ord(c)
                    self.rgb[y + j, x + i] = colours.get(c, colours['*'])

    def image(self, glyphs):
        g = glyphs[self.ch].transpose(0, 2, 1, 3).reshape(ROWS * CELL, COLS * CELL)
        c = np.clip(self.rgb, 0, 1).repeat(CELL, 0).repeat(CELL, 1)
        return (c * (DARK + (1 - DARK) * g[..., None]) * 255).astype(np.uint8)


# From Python 3.12 on, an f-string is not one string any more but a start, middles and an end, with code between them
PARTS = {getattr(tokenize, f'{kind}STRING_{part}', None) for kind in 'FT' for part in ('START', 'MIDDLE', 'END')} - {None}
INK = {'word': (255, 122, 138), 'text': (166, 218, 149), 'number': (245, 180, 110), 'note': (110, 118, 150), 'call': (130, 170, 255), 'plain': (214, 220, 240)}


def code_strip(path, line=33, size=23, left=84):
    """The whole scene file as one tall picture, coloured like in an editor. Keep the lines under 71 letters: longer ones are cut."""
    src = open(path, encoding='utf-8').read()
    font = ImageFont.truetype(os.path.join(FONTS, 'NotoSansMono-Medium.ttf'), size)
    rows = src.split('\n')
    im = Image.new('RGB', (W, line * (len(rows) + 1)), (17, 19, 31))
    d = ImageDraw.Draw(im)
    step = d.textlength('0', font=font)
    for i in range(len(rows)):
        d.text((58, i * line), str(i + 1), fill=(72, 80, 110), font=font, anchor='ra')
    toks = list(tokenize.generate_tokens(io.StringIO(src).readline))
    for k, t in enumerate(toks):
        kind = 'plain'
        if t.type == tokenize.COMMENT:
            kind = 'note'
        elif t.type == tokenize.STRING or t.type in PARTS:
            kind = 'text'
        elif t.type == tokenize.NUMBER:
            kind = 'number'
        elif t.type == tokenize.NAME:
            kind = 'word' if keyword.iskeyword(t.string) else 'call' if toks[k + 1].string == '(' else 'plain'
        elif t.type != tokenize.OP:
            continue
        # Of a doubled brace, Python hands over only the first
        text = t.string + t.string[-1] if t.type in PARTS and t.string[-1:] in ('{', '}') else t.string
        for j, part in enumerate(text.split('\n')):
            x = left + (t.start[1] if j == 0 else 0) * step
            d.text((x, (t.start[0] - 1 + j) * line), part, fill=INK[kind], font=font)
    return np.asarray(im), line, len(rows)


def panel(strip, line, count, t, seconds, name):
    out = np.zeros((PANEL, W, 3), np.uint8)
    out[:] = (17, 19, 31)
    bar = 64
    view = PANEL - bar
    far = max(0, count * line - view + line)
    y = int(far * min(1.0, t / seconds))
    part = strip[y:y + view]
    out[bar:bar + len(part)] = part
    im = Image.fromarray(out)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, bar - 1), fill=(28, 31, 48))
    d.rectangle((0, 0, W, 2), fill=(52, 58, 88))
    f = ImageFont.truetype(os.path.join(FONTS, 'NotoSansMono-Medium.ttf'), 27)
    d.text((40, 34), name, fill=(230, 234, 250), font=f, anchor='lm')
    d.text((W - 40, 34), f'running  {FPS} fps', fill=(140, 200, 150), font=f, anchor='rm')
    x = W - 62 - d.textlength(f'running  {FPS} fps', font=f)
    if int(t * 2) % 2 == 0:
        d.ellipse((x - 14, 27, x, 41), fill=(120, 220, 140))
    return np.asarray(im)


def frame(scene, page, glyphs, code, t, seconds, name):
    page.ch[:] = 0
    page.rgb[:] = 0
    scene.draw(page, t)
    im = Image.fromarray(page.image(glyphs))
    d, font = ImageDraw.Draw(im), ImageFont.truetype(os.path.join(FONTS, 'NotoSansMono-Medium.ttf'), 30)
    for y, s in ((130, f't {t:05.2f}s'), (ROWS * CELL - 44, scene.status(t) if hasattr(scene, 'status') else '')):
        if s:  # the small line on top and at the bottom, large enough for a phone
            d.rectangle((40, y - 24, 64 + d.textlength(s, font=font), y + 22), fill=(8, 9, 18))
            d.text((52, y), s, fill=(236, 238, 255), font=font, anchor='lm')
    return np.concatenate([np.asarray(im), panel(*code, t, seconds, name)], 0)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('scene')
    a.add_argument('--seconds', type=float, default=12)
    a.add_argument('--out', default='ascii.mp4')
    a.add_argument('--sound')
    a.add_argument('--sheet', help='only look: some moments in one picture, for example 1,5,9')
    o = a.parse_args()
    spec = importlib.util.spec_from_file_location('scene', o.scene)
    scene = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(scene)
    page, glyphs, code, name = Page(), atlas(), code_strip(o.scene), os.path.basename(o.scene)
    if o.sheet:
        shots = [Image.fromarray(frame(scene, page, glyphs, code, float(t), o.seconds, name)) for t in o.sheet.split(',')]
        out = Image.new('RGB', ((W + 16) * len(shots) - 16, H), 'white')
        for i, s in enumerate(shots):
            out.paste(s, ((W + 16) * i, 0))
        out.save(o.out)
        return
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-']
    cmd += (['-i', o.sound, '-c:a', 'aac', '-b:a', '192k', '-shortest'] if o.sound else []) + ['-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', o.out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(int(o.seconds * FPS)):
        p.stdin.write(frame(scene, page, glyphs, code, i / FPS, o.seconds, name).tobytes())
    p.stdin.close()
    raise SystemExit(p.wait())


if __name__ == '__main__':
    main()
