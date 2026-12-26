# Anime scene

This kit makes short vertical anime scenes: a big painted sky, clean lines, wind, petals, a small person seen from behind, and a few calm words. You get a finished MP4, 1080 x 1920, 30 pictures a second, with voice, captions and sound.

There are two ways to make the pictures. Both end in the same finishing step.

| | Way 1: code | Way 2: AI clips |
|---|---|---|
| Pictures from | a whole anime town in Three.js, in this kit | an image model and a video model |
| Cost | free | the price of your video model |
| Best for | quiet scenes in a town, sky, trains, trees, rain | other places, fights, faces, many characters |
| Same person in each shot | always | needs a reference picture |
| Start with | the steps below | [PROMPTS.md](PROMPTS.md) |

Take way 1 first. Use way 2 when your story needs something that the town does not have.

## What to install

- Node.js 20 or newer and Google Chrome
- ffmpeg (Mac: `brew install ffmpeg`, Windows: `winget install ffmpeg`, Linux: `apt install ffmpeg`)
- Python 3.10, 3.11 or 3.12

```bash
cd engine && npm install && cd ..
pip install -r tools/requirements.txt
```

Kokoro is an open voice model. It loads about 330 MB the first time and then runs on your computer. PyTorch is a separate download. On Linux without an NVIDIA card, run `pip install torch==2.13.0 --index-url https://download.pytorch.org/whl/cpu` before installing the requirements. You can leave it out and run `pip install numpy pillow` instead: the scripts then use the voice of your system, or [your own voice](#your-own-voice).

On Windows, write `python` where you see `python3`.

## Make the example

```bash
node tools/render.mjs examples/ten-seconds-late
python3 tools/voice.py examples/ten-seconds-late/film.json
python3 tools/finish.py examples/ten-seconds-late/film.json
```

The film is in `examples/ten-seconds-late/out/final.mp4`. It is 26 seconds long: somebody misses a train by ten seconds.

## Make your own

1. Copy the folder `examples/ten-seconds-late` and give it a new name.
2. Write your lines in `film.json`, one for each shot. Let one shot have no line.
3. Change the shots in `shots.js`: the place, the time of day, the clouds, the person, the camera. [RECIPE.md](RECIPE.md) explains every field and lists good camera places.
4. Look at single pictures before you render. This takes about 20 seconds:

   ```bash
   node tools/render.mjs examples/my-film --still 1,6,12
   ```

5. Run the three commands from above with your folder.

`voice.py` tells you when a line is too long for its shot. `finish.py` tells you when a caption is too short to read.

You can also give the whole folder to an AI agent. It finds its instructions in [skills/anime-scene/SKILL.md](skills/anime-scene/SKILL.md).

## Settings in film.json

| Field | What it does |
|---|---|
| `look` | colour look: `none`, `anime`, `film`, `gold`, `cold`. The code scenes already have their colours, so use `none`. Use `anime` for AI clips |
| `frame` | `full`, or `bars`: a wide picture between black bars. `ratio` is width divided by height, for example 1.78 |
| `captions.style` | `anime` (slanted, dark edge), `cinema`, `clean` |
| `captions.place` | `sky` (top middle), `top-left`, `middle`, `low`, `bar` (in the lower black bar) |
| `voice` | `name`: `bella`, `heart`, `emma`, `fenrir`, `michael`, `george`. `speed`: 0.88 is calm |
| `sound` | a list of sound beds: `kind`, `from`, `seconds`, `level`. Or `file` for your own music |
| `shots[].clip` | any video file. Any size works |
| `shots[].from`, `seconds`, `speed` | which part of the clip, how long it stays, how fast it runs |
| `shots[].line`, `after` | the words, and how many seconds after the cut they start. A bar `\|` starts a new caption, `*words*` get the second colour |
| `shots[].push`, `focus` | a slow creep, for example `[1, 1.05]`, towards a point, for example `[0.5, 0.4]` |
| `shots[].dissolve` | this shot melts in, over so many seconds |

Sound kinds: `piano`, `pad`, `drone`, `wind`, `leaves`, `rain`, `river`, `room`, `crickets`, `birds`, `train`, `bell`, `steps`, `clock`, `phone`, `fire`. All are made by `tools/sound.py`, so there is no licence to check. `piano` and `pad` know the moods `warm`, `wonder` and `sad`.

## Your own voice

Record the whole film in one file. Put it in the folder and write the times of the captions yourself:

```json
"voice": { "file": "my-voice.wav" },
"words": [
  { "text": "I missed the train", "start": 1.2, "end": 2.0, "shot": 1 },
  { "text": "by *ten seconds.*", "start": 2.0, "end": 3.3, "shot": 1 }
]
```

## If something goes wrong

- **The page needs long to start.** The town has 133 code files and is built new each time. 10 to 20 seconds is normal. The renderer waits for up to 3 minutes.
- **The picture is black or Chrome is not found.** Set `CHROME_PATH` to your Chrome program. On a computer without a graphics chip the render works, but slowly.
- **Japanese signs show empty boxes.** Install a Japanese font, for example Noto Sans JP. Nothing in the film depends on it.

## What is not ours

The town comes from [sakuragaoka-station](https://github.com/Kenton-GMI/sakuragaoka-station) (MIT). Its licence and the exact version are in `engine/third_party/sakuragaoka-station/`. The fonts Gelasio and Manrope are under the Open Font License, see `tools/fonts/`. The sky, the clouds, the light, the person, the film code and all scripts in `tools/` are written for this kit. All sources are in [kit.json](kit.json).
