# Contributing to AnimationFarm

## Add a look

Try the line "The dog ran home." What would the dog look like in a woodcut? How would it move if the scene were made of felt?

A look draws the same script in a different style. A rough sketch and a sentence about how it moves are enough to [propose a look](.github/ISSUE_TEMPLATE/new-look.md). If you're writing the code, start with a 2D look like Cartoon. You can reuse the camera moves, caption timing and picture placement.

### Run the app

Use Node.js 22.12 or newer with npm. Run these commands from the repository root and open the address Vite prints.

```sh
npm ci
npm run dev
```

On Windows, run `npm ci --ignore-scripts` instead of `npm ci`. One package has an install step that Windows can't run, and the app doesn't need it.

Leave **No voice, music only** selected while drawing. Try **Use my own audio** with a short recording to check when the character starts speaking. Choose **No music** to hear the voice and picture effects on their own.

### Give the look a name and draw it

Pick a short ID such as `woodcut`. Links save this ID, so keep it stable. Use up to 60 lowercase letters, digits or hyphens.

1. Add the ID to `FLAT` in [tests/frames.spec.js](tests/frames.spec.js). Run the frame tests below to see what the new look needs to do.
2. Put your drawing code in `src/modules/draw/`. Follow [cartoon.js](src/modules/draw/cartoon.js) for the background and character. In [draw/index.js](src/modules/draw/index.js), add the colours and caption settings to `STYLES`, then call your drawing functions from `setting()` and `picture()`. Check `prop()` if the pictures need a different treatment.
3. Choose a transition and its duration in seconds in `EFFECTS` and `LENGTH` in [transitions.js](src/modules/draw/transitions.js). Add a matching sound to `TURN` in [conductor.js](src/conductor.js). The app also checks that table when it opens a shared link.
4. Add the ID and display name to `NAMES` in [box.js](src/ui/box.js). Use the name of its category in the directory. The buttons beside the finished reel use that list, and so does the board when the directory isn't there. Check the extra row at phone width and update tests that list or count the looks.

The canvas is 1080 by 1920. The same moment must look identical when the viewer jumps back to it or saves the video. Use the supplied time and scene data. Load any assets in `prepare()` before drawing. Keep the clock, network requests and `Math.random()` out of frame drawing.

### Add a category to the directory

A category explains a style and offers its files as a pack. Copy [factory/by-hand/paper-cutout-explainer](factory/by-hand/paper-cutout-explainer/) and change five things:

1. In `category.json`, write the name and a one-sentence description. Get a new ID with `idOf` in [schemas/id.js](schemas/id.js), as the tests explain when it's wrong.
2. In `style.json`, set `recipe.renderer.id` to a look in this app. Fill in the colours, layout rules, story and an example script. `SKILL.md`, `DESIGN.md` and `LOOK.md` are written from this file.
3. In `art.json`, say what stands for the category. Write the drawing in [scripts/art](scripts/art/), without words or characters, and run `node scripts/build-art.mjs <name>`.
4. Build the kit by the rules in [factory/KITS.md](factory/KITS.md), and run `node factory/check-kit.js <name>`.
5. Run `node factory/conductor.js`, then `npm test`. The category is now on the homepage, in the search and on its own page.

Real creators are in [factory/creators.json](factory/creators.json), with the day somebody last looked at their numbers. Add the address of a public profile and its videos. Never copy their pictures or videos into this project.

[The architecture](docs/architecture.md) explains how the parts fit together.

### Add a language

A script gets its pictures, moods and places from a list of words. [words.js](src/modules/plan/words.js) has the English ones, and every other language has a file of its own, such as [spanish-words.js](src/modules/plan/spanish-words.js). You need to know the language well, but you don't need to write code.

1. Copy the list of a similar language and translate it. [lists.js](src/modules/plan/lists.js) explains each part. Leave a word out when it often means something else, or put it in a phrase. A wrong picture is worse than none.
2. Add the file to `LISTS` in [lists.js](src/modules/plan/lists.js). It's loaded only when somebody writes in that language.
3. In [language.js](src/modules/plan/language.js), add the small words that every text is full of to `COMMON`. If the language is in `OTHERS`, move them from there. A language with an alphabet of its own needs a line in `languageOf` instead.
4. Add your translation to every sentence in [sentences-in-other-languages.json](tests/sentences-in-other-languages.json), and to `STORY` and `FILES` in [languages.test.js](tests/languages.test.js).
5. Run `node --test tests/languages.test.js`. It shows which sentences got a wrong picture. Then make a reel from a real script and look at every scene.

### Check the frames

The browser tests need Chrome. The desktop ZIP is generated with Node.js, so no external `zip` command is needed. Packaging tests use PowerShell and Windows `tar.exe` on Windows, and `unzip` and `tar` on macOS or Linux. If Chrome is missing, install it with `npx playwright install chrome`. These examples use a POSIX shell.

```sh
export PW_CHANNEL=chrome
npm run test:browser -- tests/frames.spec.js
```

In PowerShell, set `$env:PW_CHANNEL = "chrome"` before running the npm command.

Once the motion and timing look right, generate the five reference frames for your 2D look.

```sh
RENEW_FRAMES=1 npm run test:browser -- tests/frames.spec.js
```

This rewrites **all** 2D strips in `tests/frames/`. Inspect the images, keep only intentional changes and rerun the tests with `RENEW_FRAMES` unset. Check a scene with two pictures, a scene with none and a line long enough to wrap. Save the reel, then open its copied link in a new tab and check that the look survived.

## Check both builds

| Command                             | What to check                                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `npm run build`                     | Builds the full app in `dist/`.                                                                                   |
| `npm run local`                     | Builds the full app and starts it with its local helper: the free writer and Voicebox voices.                     |
| `npm run build:pages`               | Builds the full app, the public site in `pages/` and its `AnimationFarm-local.zip` download.                  |
| `npm run build:github`              | Builds the site in `pages/` with a link to the latest GitHub release. Use this to check the published layout.     |
| `npm run preview -- --outDir pages` | Serves the web build in `pages/`. Try the board, voice samples, music and your own recording.                     |
| `npm test`                          | Runs the Node.js tests, including the module boundaries.                                                          |
| `npm run test:browser`              | Builds both editions and runs Playwright. Keep `PW_CHANNEL=chrome` set. Tests use stand-ins for online providers. |

Check both builds from the same working copy. In each one, press a card, then **Create a video like this**. Try an idea and a whole script, each place under **Where should we make it?**, and **Watch**, **Edit** and **Export**. See the [device checklist](docs/device-checklist.md) for playback, sharing and keyboard checks.

Both builds offer free English narration. **Preview voice** plays a clip from `public/voices/`. Only making a reel with a built-in voice should request the model. The web build needs the voice worker and dictionary, but should have no Voicebox requests. The [Pages tests](tests/pages.spec.js) use a mock model. For a real download, check the [sizes and cache behavior](docs/speed.md#built-in-voices) first.

Stop each server with Ctrl+C when you're done. For a change to the page, include screenshots at 390 and 1280 pixels wide. For a new look, include a short sample and its script. Say which browsers you tried and what you couldn't check.

## Release the desktop app and update Pages

The local Pages preview uses the ZIP in `pages/`. The published site links to the latest GitHub release, so publish the desktop app first.

1. In GitHub Actions, select **Draft desktop release** ([release.yml](.github/workflows/release.yml)) and choose **Run workflow**. This manual workflow (`workflow_dispatch`) takes the version in `package.json` with a leading `v`. For example, enter `v0.3.0` for `0.3.0`.
2. Wait for all three runners to extract the same ZIP and start the app using the Windows, macOS and Linux launchers. Resolve any failures before releasing.
3. Review the draft release, including its tag, notes, `AnimationFarm-local.zip` and `SHA256SUMS`. Publish it manually as the latest release and check that both download links work.
4. For a Pages deployment, run **publish site** ([pages.yml](.github/workflows/pages.yml)) from the same code. On the published site, choose **Desktop version** and check that **Download ZIP** gets the release you just published.

## Where the code lives

Each page has a small file that starts it: [main.js](src/main.js) for the editor, and `home.js`, `browse.js`, `category.js` and `creator.js` for the directory. They start the controls in [src/ui/](src/ui/), which call [src/conductor.js](src/conductor.js), which passes data between the folders in [src/modules/](src/modules/). Each module can import files within its own folder. Keep calls between modules in the conductor.

| Module                       | Job                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `catalog`                    | Reads the categories and packs that [factory/](factory/) writes to `public/catalog/`.         |
| `find`                       | Finds what someone typed among the names of categories and creators.                          |
| `keep`                       | Remembers in the browser what someone saved and opened.                                       |
| `drafts` | Keeps the editor draft in the browser across tabs and restarts. |
| `writer`                     | Builds a writing prompt and cleans the answer. The local app also supports one-click writing. |
| `plan`, `pictures`, `timing` | Turn sentences into scenes, choose pictures and time the words.                               |
| `draw`                       | Draws previews, transitions and captions for playback and export.                             |
| `voice`, `sound`             | Read or align speech and mix it with music and effects.                                       |
| `clips`                      | Handles optional ImagineArt video in the local app.                                           |
| `save`, `share`              | Encode a video or pack the script, look, picture changes and music setting into a link.       |

## Artwork and dependencies

Use your own work or include the source and license of anything you bring in. The project accepts MIT, Apache-2.0, BSD, ISC, OFL and CC0, plus unmodified MPL-2.0 packages. Add the required credits to [the notices](public/THIRD-PARTY-NOTICES.txt) in the same change. Leave `vendor/` untouched and discuss new dependencies before adding them.

For sensitive reports, follow [SECURITY.md](SECURITY.md).
