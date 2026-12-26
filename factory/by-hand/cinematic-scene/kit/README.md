# Cinematic scene

This kit makes short vertical films that look like real film pictures: one thing in a strong beam of light, dust, steam or smoke, a slow camera and a calm voice. You get a finished MP4, 1080 x 1920, 30 pictures a second, with voice, captions and sound.

There are three ways to make the pictures. All end in the same finishing step.

| | Way 1: code | Way 2: AI clips | Way 3: free footage |
|---|---|---|---|
| Pictures from | a dark room in Three.js, in this kit | an image model and a video model | NASA and the Internet Archive |
| Cost | free | the price of your video model | free |
| Best for | one object and light: a cup, a column, a bottle, a chess piece | people, landscapes, big places | sky, sea, sun, moon, earth |
| Start with | the steps below | [PROMPTS.md](PROMPTS.md) | [Free footage](#free-footage) |

Take way 1 first. A short story about one thing needs nothing more. Use way 2 when a person or a landscape must be in the picture, and way 3 for nature.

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
node tools/render.mjs examples/it-went-cold
python3 tools/voice.py examples/it-went-cold/film.json
python3 tools/finish.py examples/it-went-cold/film.json
```

The film is in `examples/it-went-cold/out/final.mp4`. It is 27 seconds long: a cup of tea loses its heat while the phone rings. On our computer the render took 5 seconds for each second of film.

## Make your own

1. Copy the folder `examples/it-went-cold` and give it a new name.
2. Write your lines in `film.json`, one for each shot.
3. Change the shots in `shots.js`: the things, the light, the air, the camera. [RECIPE.md](RECIPE.md) explains every field.
4. Look at single pictures before you render:

   ```bash
   node tools/render.mjs examples/my-film --still 2,7,12
   ```

5. Run the three commands from above with your folder.

`voice.py` tells you when a line is too long for its shot. `finish.py` tells you when a caption is too short to read.

You can also give the whole folder to an AI agent. It finds its instructions in [skills/cinematic-scene/SKILL.md](skills/cinematic-scene/SKILL.md).

## Free footage

```bash
python3 tools/fetch_footage.py search "sunrise timelapse"
python3 tools/fetch_footage.py get archive:moonlapse examples/while-you-slept
python3 tools/fetch_footage.py get archive:FoggySunriseInTemagami examples/while-you-slept
python3 tools/fetch_footage.py get archive:ColorfulSunriseInTemagami examples/while-you-slept
python3 tools/voice.py examples/while-you-slept/film.json
python3 tools/finish.py examples/while-you-slept/film.json
```

This makes the second example, 17 seconds: moon, fog and sun, while somebody sleeps. The three clips are CC0 and together about 470 MB. They are not in the kit.

`fetch_footage.py` writes `footage/credits.md` with the page and the licence of every clip. The mark "public domain" on the Internet Archive comes from the person who uploaded the clip, and we saw famous films and cartoons with a wrong mark. So open the page of each clip. Take clips that people filmed themselves, such as weather and landscapes. Leave out films, TV and music.

## Settings in film.json

| Field | What it does |
|---|---|
| `look` | colour look: `film` (neutral), `gold` (warm, late sun), `cold` (blue, less colour), `none` |
| `effects` | changes single values of the look: `contrast`, `saturation`, `halation`, `bloom`, `grain`, `vignette` |
| `frame` | `full`; `bars`: the picture between black bars, `ratio` is width divided by height (0.8 fits a phone well, 2.39 is the wide cinema shape); `paper`: a picture on cream paper with a big blue title above it |
| `captions.style` | `clean` (bold, white and gold), `cinema` (thin book letters), `paper` (blue on cream) |
| `captions.place` | `top-left`, `sky` (top middle), `middle`, `low`, `bar` (in the lower black bar), `title` (for `paper`) |
| `voice` | `name`: `fenrir`, `michael`, `george`, `bella`, `heart`, `emma`. `speed`: 0.86 is calm |
| `sound` | a list of sound beds: `kind`, `from`, `seconds`, `level`. Or `file` for your own music |
| `shots[].clip` | any video file. Any size works |
| `shots[].from`, `seconds`, `speed` | which part of the clip, how long it stays, how fast it runs |
| `shots[].line`, `after` | the words, and how many seconds after the cut they start. A bar `\|` starts a new caption, `*words*` become gold |
| `shots[].push`, `focus` | a slow creep, for example `[1, 1.06]`, towards a point, for example `[0.5, 0.4]` |
| `shots[].dissolve` | this shot melts in, over so many seconds |

Sound kinds: `drone`, `pad`, `piano`, `room`, `wind`, `rain`, `river`, `leaves`, `crickets`, `birds`, `fire`, `clock`, `phone`, `steps`, `train`, `bell`. All are made by `tools/sound.py`, so there is no licence to check. `piano` and `pad` know the moods `warm`, `wonder` and `sad`.

The colour look of every shot is saved as a `.cube` file in `out/work/`. You can load it in another video editor.

## Your own voice

Record the whole film in one file. Put it in the folder and write the times of the captions yourself:

```json
"voice": { "file": "my-voice.wav" },
"words": [ { "text": "It went *cold.*", "start": 1.2, "end": 2.2, "shot": 1 } ]
```

## If something goes wrong

- **Chrome is not found.** Set `CHROME_PATH` to your Chrome program.
- **The render is slow.** Use `--half` for a first look at the movement. You can also lower `samples` in the `index.html` of your film, `startFilm({ shots, samples: 16 })`. The soft parts then show small dots.
- **A clip looks soft.** It is smaller than the frame. Use `"frame": "bars"` with a `ratio` of 0.8 or 1.

## What is not ours

The room, the light, the smoke, the objects and all scripts in `tools/` are written for this kit. The render server comes from explainer-video (MIT), in `engine/core/`. The fonts Gelasio and Manrope are under the Open Font License, see `tools/fonts/`. All sources are in [kit.json](kit.json).
