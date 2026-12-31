<p align="center"><img src="public/mark.svg" width="64" height="64" alt="AnimationFarm logo"></p>

<h1 align="center">AnimationFarm</h1>

<p align="center">Turn scripts into animated videos with narration, captions and music.</p>

<p align="center">
  <a href="https://imagine-art.github.io/AnimationFarm/"><strong>Open AnimationFarm</strong></a> · <a href="https://github.com/imagine-art/AnimationFarm/releases/latest/download/AnimationFarm-local.zip">Download for Windows, macOS or Linux</a> · <a href="#run-it-on-your-computer">Setup</a> · <a href="https://github.com/imagine-art/AnimationFarm/releases/latest">Release notes</a>
</p>

<p align="center">
  <a href="https://github.com/imagine-art/AnimationFarm/releases/tag/v0.4.2"><img src="https://img.shields.io/badge/release-v0.4.2-7046db" alt="Release v0.4.2"></a>
  <a href="https://github.com/imagine-art/AnimationFarm/actions/workflows/test.yml"><img src="https://github.com/imagine-art/AnimationFarm/actions/workflows/test.yml/badge.svg?branch=main" alt="CI tests on main"></a>
  <a href="https://github.com/imagine-art/AnimationFarm/actions/workflows/release.yml"><img src="https://github.com/imagine-art/AnimationFarm/actions/workflows/release.yml/badge.svg?branch=main" alt="Windows, macOS and Linux release checks"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-22.12%2B-377a41" alt="Node.js 22.12 or newer"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-2765ae" alt="Apache 2.0 license"></a>
</p>

<p align="center">
  <a href="https://imagine-art.github.io/AnimationFarm/editor.html?category=ct_ul5l53aayqzsn5pfeul26hc6wu#r=BcExCsMwDAXQq6h_FqFZfYBC925JBhELampbQTaGpPTufe-LgTAzOgJeb6ViVsk8qmskoSNdl0xrfVKRqCTUDt2TZIqa01A_p7U-0lBqXbzdwMgI6HaC0RCWZeY7w23_aMe2MQoCqlXF7w8">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demo-still.webp">
      <source media="(max-width: 600px)" srcset="docs/demo-mobile.gif">
      <img src="docs/demo.gif" width="960" alt="In AnimationFarm, write a story about delivering pizza to the moon, swap in a rocket, try seven looks and save the video.">
    </picture><br>
    <strong>Remix this reel</strong></a> · <a href="docs/reels/">Examples</a> · <a href="docs/architecture.md">Docs</a>
</p>

**AnimationFarm** is a free, open-source video maker that runs in your browser. Start with a script or browse the creator directory for a style you like. Open a profile, watch an example and select **Create a video like this**. Enter your idea to make a vertical video you can edit and export.

Every category and creator comes with a ZIP containing `SKILL.md`, `LOOK.md`, `DESIGN.md` and a colour palette.

## Run it on your computer

One command sets everything up. It needs no password and no other program.

**Mac or Linux:** open a terminal, paste this and press Enter.

```sh
curl -fsSL https://imagine-art.github.io/AnimationFarm/install.sh | sh
```

**Windows:** open PowerShell, paste this and press Enter.

```powershell
irm https://imagine-art.github.io/AnimationFarm/install.ps1 | iex
```

It installs the app, starts it and opens it in your browser. It puts a shortcut on your desktop, and pins it to the Dock on a Mac and to the dash on Ubuntu. Windows lets only you pin an app: right-click the shortcut and choose **Pin to taskbar**. Then it downloads the free writer, 3.4 GB, so that an idea is enough on your computer alone.

If the app opens on a port other than 4321, choose the number after `localhost:` in the website’s [setup dialog](docs/setup-1280.png) before you open your video there. [See the narrow layout](docs/setup-390.png).

Run the same command again to update. If you used the default installer for v0.4.0 or v0.4.1, the upgrade moves the app into the AnimationFarm folder and keeps your downloaded writer.

To uninstall on macOS or Linux, run the following command.

```sh
curl -fsSL https://imagine-art.github.io/AnimationFarm/install.sh | sh -s -- --remove
```

On Windows, open `%LOCALAPPDATA%\AnimationFarm\remove.cmd`.

### Without a command

Install [Node.js](https://nodejs.org/) 22.12 or newer, [download the ZIP](https://github.com/imagine-art/AnimationFarm/releases/latest/download/AnimationFarm-local.zip), extract the whole folder and open `Start Windows.cmd`, `Start Mac.command` or, in a terminal, `sh "Start Linux.sh"`. Keep the terminal open while you use the app.

The ZIP includes the source code in `source/`. The [release checks](https://github.com/imagine-art/AnimationFarm/actions/workflows/release.yml) run the ZIP and the command on Windows, macOS and Linux.

<details>
<summary>Check the download</summary>

Save [SHA256SUMS](https://github.com/imagine-art/AnimationFarm/releases/latest/download/SHA256SUMS) beside the ZIP from the same release. Run `sha256sum -c SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. In Windows PowerShell, run `Get-FileHash .\AnimationFarm-local.zip -Algorithm SHA256` and compare the hash with the one in `SHA256SUMS`.

</details>

## Make your first video

1. On the homepage or in **Creators**, press a card. Its window shows the creator's profile and best videos.
2. Press **Create a video like this**. The board opens with that style. You can also open **New video** and choose a creator or a category there. Nothing is made without a choice.
3. Say what your video is about. An idea is enough. If you have a script, paste it, with a short sentence for each scene.
4. Choose where to make it, and press **Create video**.

You don't choose tools. The style says what its videos need, and the app picks the rest: who writes the script, which voice reads it, and whether the scenes are animated on your device or made by a video tool. One line under the button says what will happen and what it costs. It asks for an account only when a step can't be done without one.

| Where           | What it means                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| **Online**      | On the website. Nothing to install.                                                                        |
| **My computer** | In the desktop app. Free, and your words never leave it. Styles that need a video tool can't be made here. |
| **Both**        | In the desktop app. Your computer does what it can, and online tools do the rest.                          |

| Styles                                                               | How the scenes are made                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Cartoons, Claymation, Paper cutouts, Pixel art, Stickman, Toy worlds | Animated on your device, free                                          |
| 3D cartoons, Anime, Cinematic                                        | By ImagineArt, with credits from your account. You see the price first |
| 3D explainers, Math and data, Motion graphics, Retro 3D              | With the files on their pages, by you or your AI agent                 |

After refreshing the same tab, enter a key from the original ImagineArt account to resume the video. The editor remembers job IDs and the timing of your own narration. Choose your recording again to include its sound. You see a price for any missing clips before ordering them. If a request lost its reply, check ImagineArt history before starting over.

The six animated styles use simple looks of our own in the app, so they come close to a creator's style but don't match it yet. The files on the page of a category go much further.

### Let two people talk

Write a name and a colon in front of what somebody says, with each turn on a new line.

```text
Anna: Why do cats purr?
Ben: Nobody is quite sure!
```

Switch on **Let Anna and Ben talk to each other** under the script. Each of them gets a character on their own side of the picture and a voice, which you choose beside their names. Nobody reads the names aloud, and the captions leave them out. A line without a name goes on with whoever spoke last. This works in all seven looks. With your own recording, read both parts yourself.

A conversation has two people and up to 40 lines. A link keeps the conversation and leaves out the voices, as always.

### Everything to make it yourself

Every category has a working folder. Open it on the page, file by file, or press **Get the files** for the ZIP. In it are the code that draws the style, a recipe with numbers, skills for AI agents and an example that runs. `README.md` has the few commands from there to a finished vertical video.

`kit.json` names every repository, tutorial and paper that a kit builds on, with its licence, and says what was tested and what wasn't. We only copy what a licence allows. Nothing in a kit comes from the creators themselves.

When the video is ready, **Watch** it, **Edit** a picture or turn off the closing credit, and **Export** it. **Voice and music** on the board lets you change the voice, use your own recording, or pick other music or a track of your own.

### Save the parts you need

In **Export**, drag the slider under your reel to pause on a frame. The arrow keys move it one frame at a time, and Page Up and Page Down move it one second. Select **Cover image** to save that frame as a 1080 × 1920 PNG.

The editor saves one draft in this browser for 30 days after your last edit. **Clear** removes it. Reopen the editor to continue with your words, picture choices, music setting, captions and closing credit. Choose your uploaded files again. The draft leaves out API keys, paid job IDs and the files themselves.

**Storyboard** downloads one HTML file with a picture, time range and script for every scene. Wait for the voice to finish so the times match the reel. Open the file in a browser, even offline, and choose **Print** to put it on paper or save a PDF. The pictures include your own photos, so check the sheet before sharing it. Captions and the closing credit stay off the pictures so you can read the lines beside them.

Under **Show captions in the video** you choose how the captions look. Press a ready-made style, such as **Bold yellow** or **One word**, or set each part in the menus, which a phone keeps behind **Customize**: the position, the size, the colour of the spoken word, a box behind the words, what the spoken word does, and ALL CAPS. A link to your reel keeps these choices.

For a video you can caption in another editor, switch off **Show captions in the video** before you save. **Captions** downloads an editable SRT file with the same base name as your video. Wait for any narration to finish so the timing matches. For the words alone, choose **Script TXT** to download one line per scene without timestamps. In a conversation, the names are in this file and in the storyboard, but not in the captions.

**Voice only** saves a 48 kHz WAV with the pauses from your video. It leaves out the music and sound effects. The button appears when a voice or recording is ready.

On a phone, the reel stays in a corner of the screen while you scroll through the choices in **Export**. Press it to pause or play. Press × to see what is underneath.

## Seven looks

These are smaller MP4 copies of reels we made with the built-in voices. [Get the exact scripts and fact sources](docs/reels/README.md) to make your own versions.

| Look     | Reel                                                              | Voice  |
| -------- | ----------------------------------------------------------------- | ------ |
| Toy      | [Why does coffee wake you up?](docs/reels/toy.mp4)                | Bella  |
| Clay     | [An octopus has three hearts](docs/reels/clay.mp4)                | Fenrir |
| Paper    | [Why do paper cuts hurt so much?](docs/reels/paper.mp4)           | Bella  |
| Cartoon  | [Why do cats knock things off tables?](docs/reels/cartoon.mp4)    | Emma   |
| Stickman | [Why does thunder come after lightning?](docs/reels/stickman.mp4) | Fenrir |
| Pixel    | [What if the moon vanished tonight?](docs/reels/pixel.mp4)        | Emma   |
| Chalk    | [Why is the sky blue?](docs/reels/chalk.mp4)                      | Bella  |

## Your audio and video

Bella, Fenrir and Emma are free English voices. They're available in the desktop app and the web build. **Preview voice** plays a short MP3 that comes with the app. It won't read your script or download the voice model.

The first time you press **Create video** with a built-in voice, your browser gets code from jsDelivr and voice files from Hugging Face. The model is about 86 MB with compatible WebGPU graphics or 178 MB on the CPU. If the graphics version fails, the browser may download the CPU model too. Your device reads the script.

All three voices share the model. The browser can reuse it in the same profile on the same site. Switching between the web and desktop apps, clearing site data or running low on storage can mean another download. [More on voice speed and caching](docs/speed.md#built-in-voices).

To read your script aloud, open **Voice and music → Record narration**. Press **Start recording** and allow microphone access. You can pause, resume and listen back before choosing **Use recording**. Closing the window discards the take and keeps your previous voice. Recording stops after three minutes of audio. The take stays on this device and is lost if you reload the page.

Recording needs a supported browser on HTTPS or localhost. If you already have a recording or can't use the microphone, choose **Use my own audio** and select an MP3, WAV or M4A up to 50 MB and three minutes long. Either way, the editor estimates caption timing from pauses and word lengths. Read the script as written and pause briefly between sentences.

To show your own photo or logo, make the video, open **Edit**, press **Change** or **Add a picture** in a scene and choose **Use your own picture**. JPG, PNG, WebP and SVG files up to 25 MB work in every look. The empty edges of a logo are cut off, and a border keeps it apart from the background. The picture is gone when you load the page again.

Reels run up to three minutes at 1080 × 1920 and 30 frames per second. The editor tries MP4 first, then WebM. If you can't save either format, try desktop Chrome. We verified MP4 export in Chrome on Linux.

For your own track, choose **Use my own music** under **Music** and select an MP3, WAV or M4A up to 50 MB and 10 minutes long. A short track repeats until the video ends, and a long one stops with it. The end fades out. The editor sets the volume, so the track stays quiet under a voice. The track is gone when you load the page again. Only use music you have the right to use.

Toy and Clay need WebGL 2. Try Paper if your device struggles with 3D. See [the speed tests](docs/speed.md) for timings on a laptop.

## What stays on your device?

The app has no server of its own and no analytics. Your recording, your own pictures and your video stay on your device. The profiles and videos of creators come straight from Instagram, in its own player.

**A remix link contains your script.** Anyone with it can read the words, see your look and picture changes and edit a copy. Links also keep your music setting, including **No music**. Older links use **Match the style**. Links leave out the voice choice and recording. They also leave out your own pictures, and show one of ours for that word instead. Send the saved video if you want someone else to hear your narration. A `localhost` link only works on your computer while the app is running.

Your own music stays on your device too. A link leaves it out and uses **Match the style**.

### Services you can connect

| When you choose                                   | What happens                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Voicebox](https://github.com/jamiepine/voicebox) | Desktop app only. Open Voicebox and reload the editor to see its voices. The local helper passes it one line at a time. Only use voices you have permission to use.                                                                                                                          |
| The free writer                                   | Desktop app only. A small open model, [Gemma 4 E2B](https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf), writes on your computer with [llama.cpp](https://github.com/ggml-org/llama.cpp). It is downloaded once and nothing is sent anywhere. It makes mistakes, so check the facts. |
| OpenRouter or DeepSeek                            | The service gets your idea. The editor sends the script it wrote back to the same service to pick pictures.                                                                                                                                                                                  |
| ImagineArt video                                  | The editor sends scene descriptions that include your script to ImagineArt. It shows a price and asks before spending credits.                                                                                                                                                               |

Online services may charge your account. The editor keeps API keys in the tab's memory. We tested the connections with simulated accounts and a Voicebox stand-in. Real sign-in, paid clips and the Voicebox app still need testing.

## Start from source

With Node.js 22.12 or newer installed, open a terminal in the repository root or the `source/` folder inside the extracted desktop ZIP.

```sh
npm ci
npm run local
```

On Windows, run `npm ci --ignore-scripts` instead of `npm ci`. One package has an install step that Windows can't run, and the app doesn't need it.

To edit the app, run `npm run dev` and open the local address Vite prints. Run `npm test` for the logic and packaging checks. The desktop ZIP is generated with Node.js, so no external `zip` command is needed. Windows uses PowerShell and its built-in `tar.exe`; macOS and Linux use `unzip` and `tar` for the packaging checks.

```sh
PW_CHANNEL=chrome npm run test:browser
npm run build:pages
npm run preview -- --outDir pages
```

The static preview in `pages/` includes its own desktop ZIP. The full app goes in `dist/`. See [Contributing](CONTRIBUTING.md) for browser setup and [how to add a look](CONTRIBUTING.md#add-a-look). For a security issue, follow [the reporting guide](SECURITY.md).

## Credits and license

Built by [ImagineArt](https://github.com/imagine-art) and licensed under [Apache 2.0](LICENSE).

Thanks to Kay Lousberg for the KayKit characters and sets, and to the people behind collage-motion, Tabler Icons, three.js, Rough.js and gl-transitions. The built-in voices use Kokoro through HeadTTS. Mediabunny saves the video. See [third-party notices](public/THIRD-PARTY-NOTICES.txt) for the full credits and licenses.
