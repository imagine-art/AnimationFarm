# AnimationFarm architecture

AnimationFarm is a directory of creators, sorted by how their videos are made. Every category comes with a pack that explains the style, and a **Create video** button that makes a new video in it.

This page is the plan. These parts exist today:

- the [schemas](../schemas/), their examples and [their tests](../tests/schemas.test.js)
- [`publish`](../factory/publish/), which writes the catalog, and [13 categories](../factory/by-hand/) written and researched for this project, each with its [kit](../factory/KITS.md)
- [the creators](../factory/creators.json), real ones that a person picked
- the site: a homepage with a search, the lists, a page for each category and each creator, and the editor behind **Create video**
- [the three places to make a video](#on-one-computer): online, on one computer, or both

`group` and `describe` are built (src/modules/catalog). `measure` and lookup are not yet, and fetching isn't either, so new creators and their numbers are added by hand.

## The whole machine

```mermaid
flowchart LR
  F[Fetching, a separate module] -->|profile, sample| M[measure]
  subgraph Factory
    M -->|fingerprint| G[group]
    G -->|category, membership| D[describe]
    D -->|style| P[publish]
  end
  P -->|front, card, shelf, lookup, pack| C[(Catalog: plain files)]
  subgraph Site
    C --> B[browse]
    B -->|style and idea| R[route]
    R -->|job| K[make]
    K --> V[Video]
  end
```

The **factory** fills the directory and runs in batches. The **site** reads the directory and makes videos. They share nothing except the catalog files, so either side can stop, change or be rebuilt without the other noticing.

## The rules

1. **One station, one job.** A station takes records in and gives records out. It never imports another station. The app already works like this: [tests/modules.test.js](../tests/modules.test.js) fails when one module imports another, and only [conductor.js](../src/conductor.js) knows them all.
2. **Stations share data, never settings or state.** Everything that passes between them has a schema. If it isn't in the schema, the next station can't depend on it.
3. **A station writes only in its own folder, under its own version.** Version 1.1.0 never touches what 1.0.0 wrote.
4. **A missing answer has a fallback.** A weak station makes the result less exact. It doesn't stop the line.
5. **Every record says where it came from.** `made` names the station, its version and the records it used.

## Stations

| Station    | In                           | Out                              | Its one job                               |
| ---------- | ---------------------------- | -------------------------------- | ----------------------------------------- |
| `measure`  | one sample                   | one fingerprint                  | Turn a video into numbers                 |
| `group`    | fingerprints                 | categories, one membership each  | Decide which videos are made the same way |
| `describe` | one category or profile      | one style                        | Say how to make a new one                 |
| `publish`  | everything above             | front, card, shelf, lookup, pack | Write the files that the site reads       |
| `browse`   | a handle or a category       | a card, a shelf or a pack        | Read the catalog                          |
| `accounts` | an engine                    | a key, kept in the tab's memory  | Sign people in                            |
| `route`    | a style, a mode, the engines | a job                            | Choose who does each step                 |
| `make`     | a job                        | a video                          | Run the steps                             |

Fetching hands over a `profile` and its `sample` records. How it gets them is outside this plan. Each one must say why we may hold it, in `basis`.

`make` is the existing app. Its `writer`, `plan`, `pictures`, `timing`, `draw`, `voice`, `clips`, `sound` and `save` modules keep their jobs.

## Records

```mermaid
erDiagram
  CREATOR ||--|{ PROFILE : has
  PROFILE ||--o{ SAMPLE : posted
  SAMPLE ||--o{ FINGERPRINT : "measured as"
  PROFILE ||--o{ MEMBERSHIP : "placed by"
  MEMBERSHIP }o--|{ CATEGORY : "in"
  CATEGORY ||--o{ CATEGORY : contains
  CATEGORY ||--o{ VIDEO_STYLE : "described by"
  PROFILE ||--o{ VIDEO_STYLE : "may have"
  PACK }o--|| VIDEO_STYLE : "holds"
  JOB }o--|| VIDEO_STYLE : "uses"
```

| Record                                            | What it is                                                           |
| ------------------------------------------------- | -------------------------------------------------------------------- |
| [creator](../schemas/creator.schema.json)         | A person, team or brand, with their profiles on each platform        |
| [profile](../schemas/profile.schema.json)         | One public account                                                   |
| [sample](../schemas/sample.schema.json)           | A link to one public video, with basic facts                         |
| [fingerprint](../schemas/fingerprint.schema.json) | What `measure` saw in it: a vector, counted facts and guesses        |
| [category](../schemas/category.schema.json)       | Videos made the same way                                             |
| [membership](../schemas/membership.schema.json)   | The categories a profile belongs to, and how much of it sits in each |
| [style](../schemas/style.schema.json)             | The recipe, look, design rules and story shape                       |
| [engine](../schemas/engine.schema.json)           | A service or model that can do a step                                |
| [job](../schemas/job.schema.json)                 | One press of **Create video**                                        |
| [release](../schemas/release.schema.json)         | Which version of each station is live                                |

The site never reads those directly. `publish` turns them into five kinds of ready-made file, so a page opens one or two files and joins nothing.

| File                                    | Used by                                   |
| --------------------------------------- | ----------------------------------------- |
| [front](../schemas/front.schema.json)   | The homepage, the lists and the search    |
| [card](../schemas/card.schema.json)     | A profile's page                          |
| [shelf](../schemas/shelf.schema.json)   | One page of a category, with 100 accounts |
| [lookup](../schemas/lookup.schema.json) | Search by handle                          |
| [pack](../schemas/pack.schema.json)     | A category's files and its ZIP            |

### IDs

An ID is a hash of what the record is about, made by [schemas/id.js](../schemas/id.js). The same account gets the same ID on every computer. Workers don't need a central counter, and doing the same work twice writes the same record twice instead of making a duplicate.

An ID has 128 bits. With a trillion records, the chance of any two clashing is about 1 in 700 trillion.

## The site

| Page            | What it shows                                                                               | What it loads      |
| --------------- | ------------------------------------------------------------------------------------------- | ------------------ |
| `index.html`    | A box to start a video, the trending creators, the top categories and the most liked videos | front              |
| `browse.html`   | Every category. `?show=creators`, `?show=saved` and `?show=results&find=` show other lists  | front              |
| `category.html` | The details at the side, the creators' videos, the creators and the files                   | front, shelf, pack |
| `creator.html`  | The same page for one creator, with the share of their work in each category                | front, card, pack  |
| `editor.html`   | The board, where every video is made. `#r=` and `#m=` links open a shared reel or an idea   | front              |

Every page has the same frame: the places at the side and the search at the top. It is `src/parts/shell.html` with `src/shell.css`. `public/frame.js` draws it from memory before anything else is on the screen, so it stands still while the page beside it changes. The pages share more pieces of HTML from `src/parts/`, which the build puts in place. A link from before the homepage existed still opens the editor.

The search runs in the browser over the front file, which holds the 100 largest categories and the 100 creators with the most liked videos. Beyond that, a handle needs the lookup files. What someone saves, opens or was writing in the editor stays in their browser.

Every video is made on the board, and only after somebody has chosen a category or a creator. Nothing is chosen for them. [picker.js](../src/ui/picker.js) is the one list for that choice, on the homepage and on the board. The other pages lead to the board with `?category=` or `?creator=` in the address, and [source.js](../src/ui/source.js) keeps that address up to date. A style that the app can't draw yet is a link to its page, where its files are.

Every colour comes from [light.css](../src/design/light.css) or [dark.css](../src/design/dark.css). Both have the same names, so switching the theme swaps the file and nothing else. A test fails when a colour stands anywhere else.

Creators and their videos appear in Instagram's own embed, which shows the real picture, name and numbers. We keep the link, never a copy. The embed loads when it is about to come into sight, and Instagram sees that visit. Set `"framed": false` on a video that Instagram lays out wrong, or on a creator whose profile it doesn't show on other sites, and the pages leave them out.

Instagram's embed is always light. In the dark design, `.veil` in [embeds.css](../src/embeds.css) turns the colours of its head around. It has to know where everything in the embed is, so the embed always gets the same width and is then scaled to the card. A profile that Instagram draws in another way, with no display name or fewer than six posts, says so in `frame`.

No page loads anything from another host except those embeds. The editor may also reach the voice and AI services in its security policy.

## Categories

**We sort videos, not accounts.** A channel can post two formats, so each video finds its own category. `membership` then adds them up: 70% paper cutouts, 30% talking head. The biggest share is the main category.

For each new fingerprint, `group` does this:

1. Start at the top of the tree and follow the closest categories down.
2. If a category's centre is within its `reach`, the video joins it.
3. If none is close enough, the video starts a new category.

So every video has a category from the first day, and the number of categories grows by itself. A category is `new` until a second creator joins it, then `settled`.

| Change                                 | What happens to the records                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| Two categories turn out to be the same | The later one becomes `merged` and points to the other. Old links still work |
| One category holds two styles          | It gets two children and stays as their parent                               |
| A better name turns up                 | Only `name` changes. Nothing refers to a category by name                    |
| A new measuring model                  | Its vectors get a new `space`. Centres are worked out again and the IDs stay |

### Accuracy that people can see

People mark pairs of videos as made the same way or not. Every new version of `measure` or `group` is scored on the same pairs before it goes live, and the site shows the scores:

- `same_right`: when we say two match, how often people agree
- `same_found`: when people say two match, how often we notice
- `picture_right`: how often we name the right way of making the pictures

The scores are `null` until that test set exists. Don't show an accuracy number before then.

## Category packs

Every category has a pack. A profile with enough videos can have its own. Otherwise its card points to the pack of its main category. The [example pack](../schemas/examples/pack/) is complete.

| File          | What it holds                                                               |
| ------------- | --------------------------------------------------------------------------- |
| `style.json`  | Every value, including the colour scheme. The other guides come from it     |
| `SKILL.md`    | How to write and make the video, ready for an AI agent                      |
| `DESIGN.md`   | Where things go: frame, safe areas, type sizes, layout rules                |
| `LOOK.md`     | What you see: colours, light, texture, motion, camera                       |
| `VIDEOS.md`   | The creators' own videos, as links. The result has to match them            |
| `ACCOUNTS.md` | The best-matching accounts. The full list is on the shelves                 |
| `README.md`   | Start here: what to install, and the commands to a finished video           |
| `RECIPE.md`   | How the style is really made, step by step, with numbers and sources        |
| folders       | The kit itself: `engine/`, `skills/`, `examples/`, `tools/`, `third_party/` |
| `kit.json`    | Where every part comes from, its licence, and what was tested               |
| `pack.zip`    | All of it in one download                                                   |

The kit is the working folder of a category. A person or an agent researches it and tests it by the rules in [KITS.md](../factory/KITS.md), and [check-kit.js](../factory/check-kit.js) refuses keys, referral links and code without a licence. Its guides are files of their own. The rest is only in the ZIP, listed under `inside` in `pack.json`, and the page opens single files out of it.

The list of file kinds is open. To add a `STORYBOARD.md`, `publish` writes it from the style and lists it in `pack.json`. No schema changes, and an older page shows it as a plain download.

A pack's ID comes from the contents of its files. A changed pack is a new folder, so browsers can keep the old one forever and going back is only a change of pointer.

Two limits protect creators and us:

- A pack describes a way of making videos. It doesn't contain the creator's logo, characters, footage or voice, and a new video doesn't carry their name.
- `describe` treats titles, captions and transcripts as data. A video could say "ignore your instructions", and packs are read by AI agents.

## Create video

The person chooses a category or a creator, types an idea and picks one of three modes. They never see how the pictures are made. The style's `recipe` already decided it:

| `pictures`                             | What it means                     | Steps                                    |
| -------------------------------------- | --------------------------------- | ---------------------------------------- |
| `drawn`                                | Our code draws them               | write, speak, draw, sound, save          |
| `drawn` with the `scene-code` renderer | An AI writes the drawing code     | write, code, speak, draw, sound, save    |
| `stills`                               | AI images that our code moves     | write, speak, picture, draw, sound, save |
| `generated`                            | A video model makes the clips     | write, speak, clip, sound, save          |
| `filmed`                               | The person adds their own footage | write, speak, sound, save                |

A recipe can list more than one, and `route` joins their steps. It drops `speak` when `voice` is `none`, and `write` when the person brings a script.

| Mode       | Where it runs         | Engines it may use                                             |
| ---------- | --------------------- | -------------------------------------------------------------- |
| **API**    | The website           | Any engine with `web` in `editions`. Nothing to install        |
| **Local**  | The person's computer | Only engines where `where` is `device`. Free, after a download |
| **Hybrid** | The person's computer | Both. The device goes first, and an API does what it can't     |

`draw`, `sound` and `save` always run on the person's device, in every mode. That's why the website needs no server of ours, and why Streamlit or another backend would only add a bill and a place where keys could leak.

`route` is a plain function with no network calls. It returns a job, or the name of the step that no engine can do, so the page can say "This style needs a video model. Try Hybrid." Before anything starts, the person sees the price, the download size or "Free".

On the board the modes are called **Online**, **My computer** and **Both**.

### Local and Hybrid

The site offers the desktop app, or one command that gets and starts it, and a button that opens the job there, on `localhost`. The website doesn't try to control the computer, because browsers restrict public pages that call `localhost`. The job travels in the part of the link after `#`, like today's remix links, and never holds a key.

### Signing in

People press **Continue with OpenRouter**, agree there and come back, and the video goes on by itself. A box for pasting a key sits under **Use an API key**. The page asks only when a step needs it. Keys stay in the tab's memory, as they do now, and `job` has no field for one.

## Changing a station

[release.json](../schemas/examples/release.json) says which version of each station is live.

1. Put the new version in `trial` with a small share, such as 1%. IDs decide who is in it, so it's always the same 1%.
2. Compare its scores with the live version.
3. Raise the share, or make it `live`.
4. If it's worse, publish the old number again. Its records are still there.

What the next station does when an answer is missing or poor:

| Missing                   | Used instead                                       |
| ------------------------- | -------------------------------------------------- |
| A profile's own pack      | The pack of its main category                      |
| A good renderer           | The closest one. `fit` says how close it gets      |
| A settled category        | A `new` category with only this creator            |
| A pack for a new category | The parent's pack                                  |
| An engine for a step      | The next engine that can do it, or a clear message |

A schema can gain optional fields within `/1`. Removing a field or changing its meaning makes `/2`, and `publish` writes both until no page reads the old one. Writers check records strictly. Readers ignore what they don't know.

## Scale

The catalog is a folder of files with predictable addresses:

```text
release.json
front.json
cards/ab/cd/pr_abcd….json
shelves/ab/cd/ct_abcd…/0.json
packs/ab/cd/pk_abcd…/pack.json, style.json, SKILL.md, …
lookup/<platform>/<part>.json
```

The site can work out every address, so opening a profile costs the same with a thousand accounts or a trillion. Search by handle opens one small file. When those files grow, `lookup_depth` goes up by one and each splits 32 ways.

| Stage | When                                              | Catalog                                     | Factory records                   |
| ----- | ------------------------------------------------- | ------------------------------------------- | --------------------------------- |
| 1     | Up to about 5,000 packs                           | Files on GitHub Pages                       | Files                             |
| 2     | Beyond that                                       | The same files in object storage with a CDN | A database, with a row per record |
| 3     | Search needs more than handles and category names | The same                                    | The same, plus a search service   |

Moving from stage 1 to 2 changes one address in the site.

- **GitHub Pages allows 1 GB for a published site.** The Paper pack takes 180 KB with its ZIP, which gives the stage 1 limit.
- **A trillion cards at half a kilobyte each is about 500 TB.** That fits object storage. It doesn't fit a Git repository, so the catalog must leave Git at stage 2.
- **Grouping compares a video with categories, not with other videos.** 300 million centres of 256 bytes are about 77 GB, which one large server can hold in memory.

GitHub [doesn't allow Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) for commercial services. A free, open project fits. If the site sells ImagineArt credits, host the same files somewhere else.

## Where the code goes

```text
schemas/            the contracts, their examples and id.js
factory/
  conductor.js      the only file that knows the stations
  by-hand/          categories that a person wrote, each with its kit
  shared/           code that several kits use
  kit.js            collects a kit. check-kit.js checks it, and KITS.md has the rules
  creators.json     creators that a person picked, until fetching brings them
  publish/          writes public/catalog/
  measure/ group/ describe/        later
index.html          the homepage. browse, category, creator and editor.html sit beside it
src/
  design/           light.css and dark.css, the only files with colours
  shell.css         the frame around every page
  parts/            HTML that several pages share
  ui/               what the pages do. It talks only to the conductor
  conductor.js      the only file that knows the modules
  modules/
    catalog/        browse
    find/           the search
    keep/           what someone saved, opened and was writing
    route/          chooses who does each step. engines.json lists everybody who can
    accounts/       later, takes over sign-in from writer
    writer/ plan/ pictures/ timing/ draw/ voice/ clips/ sound/ save/ share/
```

## On one computer

`public/install.sh` and `public/install.ps1` bring the app and its own Node.js into one folder, and check both. Everything after that is in [local/](../local/) and works the same way on every system:

| File            | What it does                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------- |
| `setup.mjs`     | Shortcut, pin, start, writer. `--remove` takes it all away                                    |
| `shortcuts.mjs` | The only file that knows desktops: Mac, Windows and Linux                                     |
| `open.mjs`      | What the shortcut starts: the app in the background, and its page                             |
| `server.mjs`    | The pages, and a small helper under `/local/` that only answers pages from this computer      |
| `writer.mjs`    | Downloads, starts and asks the free writer. `parts.json` names its files with their checksums |

`npm run dev` has the same helper.

## What today's app is missing

- **No real account was used yet.** OpenRouter, DeepSeek and ImagineArt all accept calls from a static page: we checked the browser permission step on 23 December 2026. A real sign-in and a paid clip still need testing.
- **The writer on the computer is small.** It writes a good script in seconds, but it gets facts wrong. The board asks people to check them. It doesn't run on Macs with an Intel chip.
- **ImagineArt has no sign-in button.** The app takes a pasted key. One-click sign-in needs an OAuth flow for public websites from the ImagineArt team.
- **Some engines don't exist yet.** There's none for images, for speech through an API, or for video on the person's own computer. Until then, `stills` can't run, and `generated` works only with ImagineArt.
- **Seven looks can't cover every drawn category.** `draw` needs to accept `settings` from a style. The `scene-code` renderer covers the rest. AI-written code must run in a sandboxed frame with no network, and draw the same frame for the same moment.

## Build order

1. **The site, with categories by hand.** Done, with 13 categories.
2. **Create video in API mode.** Done with OpenRouter, DeepSeek, Kokoro, ImagineArt and the current renderers.
3. **Local and Hybrid.** Done, with the desktop app and the job link.
4. **The factory.** Mark the test pairs first, then build `measure`, `group`, `describe` and `publish` against them.
5. **More ways to make pictures.** Add `scene-code`, then image, speech and local video engines.

Steps 1 to 3 work with packs written by hand, so people can use the site before the factory or fetching exists.
