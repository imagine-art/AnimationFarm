// The board: what it asks, what it works out by itself, and the three things to do with a finished video.
import { expect } from '@playwright/test';
import { addressOf, board, choose, copies, idea, openOptions, test, useVoice } from './directory.js';

const script = 'A cat taps a mug. It falls off the table.';
const step = (page, id) => page.locator(`#steps [data-step="${id}"]`);
const current = (page, id) => expect(page.locator('#steps [aria-current="step"]')).toHaveAttribute('data-step', id);
const plan = (page) => page.locator('#plan');

async function start(page, address = board()) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(address);
  await page.waitForFunction(() => window.ready);
}

test('the board first asks only whose style to copy', async ({ page }) => {
  await start(page, '/editor.html');
  await expect(page.locator('h1')).toHaveText('Whose style do you want to copy?');
  await expect(page.locator('#picker')).toBeVisible();
  for (const id of ['chosen', 'ask', 'steps']) await expect(page.locator(`#${id}`)).toBeHidden();
  await expect(page.locator('#picker').getByRole('option', { selected: true })).toHaveCount(0);
  // The creators are there as Instagram shows them.
  await expect(page.locator('#picker iframe').first()).toHaveAttribute('src', /^https:\/\/www\.instagram\.com\//);
  await page.getByRole('option', { name: 'Clayrified' }).click();
  await expect(page.locator('h1')).toHaveText('Copy Clayrified’s style');
  await expect(page.locator('#picker')).toBeHidden();
  await expect(idea(page)).toBeFocused();
});

test('it asks what the video is about and where to make it, and nothing else', async ({ page }) => {
  await start(page);
  const asked = page.locator('#ask :is(textarea, input, select, summary, button):visible');
  expect(await asked.evaluateAll((all) => all.map((el) => el.id || el.value || el.textContent))).toEqual([
    'script',
    'open-script', // another way to answer the first question, and nobody has to use it
    'hybrid',
    'local',
    'make',
    'Voice and music',
  ]);
  await page.locator('#make').click();
  await expect(page.locator('#need')).toHaveText('Write what your video is about first.');
  await expect(idea(page)).toBeFocused();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'write');
  await idea(page).fill(script);
  await expect(page.locator('#need')).toBeHidden();
});

test('the style decides the voice, the writer and the pictures, and the board says so', async ({ page }) => {
  await start(page);
  await expect(page.locator('#voice')).toHaveValue('builtin/af_bella');
  await expect(plan(page)).toHaveText(
    /^We write the script, read it aloud, make every scene and add music and captions\. Free\. An AI writes it, so check the facts\. The voice is downloaded once, \d+ MB\.$/,
  );
  await idea(page).fill(script);
  await expect(plan(page)).toHaveText(
    /^We read your words aloud, make every scene and add music and captions\. Free\./,
  );
  await choose(page, 'Clay');
  await expect(page.locator('#voice')).toHaveValue('builtin/am_fenrir');
  await choose(page, 'Cinematic');
  await expect(plan(page)).toContainText('It uses credits from your ImagineArt account, and you see the price first.');

  // Only this computer: it says what is missing, and who can do it.
  await page.getByRole('radio', { name: 'Only this computer' }).check();
  await expect(plan(page)).toHaveText('This style needs a video tool that works online. Choose “With online tools”.');
  await page.locator('#make').click();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'write');
  await choose(page, 'Paper');
  await expect(plan(page)).toContainText('Free.');
  await idea(page).fill('Why do cats purr?');
  // These tests open the page without the app behind it. tests/local.spec.js has the app.
  await expect(plan(page)).toContainText('Open AnimationFarm again');

  // Somebody who chose a voice keeps it with every style.
  await useVoice(page, 'builtin/bf_emma');
  await choose(page, 'Clay');
  await expect(plan(page)).toBeVisible();
  await expect(page.locator('#voice')).toHaveValue('builtin/bf_emma');
});

test('a finished video can be watched, edited and exported, and the board keeps every choice', async ({ page }) => {
  await start(page);
  await choose(page, 'Stickman');
  await idea(page).fill(script);
  await useVoice(page, '');
  await page.locator('#music').selectOption('calm');
  await page.locator('#make').click();
  await current(page, 'watch');
  await expect(step(page, 'watch')).toBeVisible();
  await expect(page.locator('#steps button')).toHaveCount(3);
  await expect(page.locator('#reel')).toBeVisible();
  await page.locator('#advance').click();
  await current(page, 'edit');
  await expect(page.locator('#scenes')).toBeVisible();
  await page.locator('#advance').click();
  await current(page, 'export');
  await expect(page.locator('#export-info')).toBeVisible();
  await expect(page.locator('#scenes')).toBeHidden();
  await expect(page.locator('#save')).toBeFocused();
  await expect(page.locator('#export-time')).toContainText('2 scenes');
  await expect(page.locator('#export-voice')).toHaveText('None');
  await expect(page.locator('#export-music')).toHaveText('Calm');
  await expect(page.locator('#export-credit')).toHaveText('On');
  await page.locator('#endline').uncheck();
  await expect(page.locator('#export-credit')).toHaveText('Off');
  await page.locator('#return-edit').click();
  await current(page, 'edit');
  await expect(page.locator('#export-info')).toBeHidden();
  await step(page, 'watch').click();
  await expect(page.locator('#pause')).toBeFocused();
  await step(page, 'export').click();
  await expect(page.locator('#export-info')).toBeVisible();

  await page.getByRole('button', { name: 'Change the words' }).click();
  await expect(idea(page)).toHaveValue(script);
  await copies(page, 'Stickman');
  await expect(page.locator('#voice')).toHaveValue('');
  await expect(page.locator('#music')).toHaveValue('calm');
});

test('the board shows the real profile of the creator, and the address keeps the choice', async ({ page }) => {
  await start(page, '/editor.html');
  await page.getByRole('option', { name: 'Clayrified' }).click();
  const clayrified = addressOf('Clayrified').split('id=')[1];
  expect(new URL(page.url()).search).toBe(`?creator=${clayrified}`);
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await copies(page, 'Clayrified');
  await expect(page.locator('#chosen iframe')).toHaveAttribute('src', 'https://www.instagram.com/clayrified_/embed/');
  const profile = page.getByRole('link', { name: 'See Clayrified on Instagram' });
  await expect(profile).toHaveAttribute('href', 'https://www.instagram.com/clayrified_/');

  // Escape keeps the choice, and the search goes through creators and categories.
  await page.locator('#change').click();
  await page.getByLabel('Find a category or creator').fill('pixel');
  await expect(page.locator('#picker').getByRole('option', { name: 'Pixel art' }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await copies(page, 'Clayrified');
  await choose(page, 'Pixel');
  await copies(page, 'Pixel');
  expect(new URL(page.url()).search).toMatch(/^\?category=ct_/);
});

test('layout: every state of the board fits narrow and wide screens', async ({ page }) => {
  const fits = async (state) => {
    for (const width of [320, 390, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 840 });
      const outside = await page.evaluate(() =>
        [...document.querySelectorAll('main :is(a, button, input, textarea, select, h1)')]
          .filter((el) => {
            const box = el.getBoundingClientRect();
            return box.width && (box.left < -1 || box.right > innerWidth + 1);
          })
          .map((el) => el.id || el.textContent),
      );
      expect(outside, `${state} at ${width}px`).toEqual([]);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(over, `${state} at ${width}px`).toBeLessThanOrEqual(0);
    }
  };
  await start(page, '/editor.html');
  await fits('choosing');
  await page.getByRole('option', { name: 'Clayrified' }).click();
  await idea(page).fill(script);
  await fits('asking');
  await openOptions(page);
  await fits('with voice and music');
  await useVoice(page, '');
  await page.locator('#make').click();
  await expect(page.getByRole('button', { name: 'Save video' })).toBeVisible();
  await fits('watching');
});

test('voice previews play local MP3s only on request and stop when the video is made', async ({ page, baseURL }) => {
  await start(page);
  const outside = [];
  const clips = new Set();
  await page.route(/^https?:/, (route) => {
    const url = new URL(route.request().url());
    if (url.host === 'www.instagram.com') return route.fallback();
    if (url.origin !== baseURL) {
      outside.push(url.href);
      return route.abort();
    }
    if (url.pathname.endsWith('.mp3')) clips.add(url.pathname);
    return route.continue();
  });
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.muted = true;
      this.loop = true; // A natural ending must not count as stopping when another voice is chosen.
      window.preview = this;
      return play.call(this);
    };
  });

  const preview = page.locator('#hear-voice');
  const playing = () => page.evaluate(() => !window.preview.paused && window.preview.currentTime > 0);
  await useVoice(page, '');
  await expect(preview).toBeHidden();
  for (const id of ['af_bella', 'am_fenrir', 'bf_emma']) {
    await page.locator('#voice').selectOption(`builtin/${id}`);
    await expect(preview).toHaveText('Preview voice');
    const path = `/voices/${id}.mp3`;
    expect(clips.has(path)).toBe(false);
    await preview.click();
    await expect(preview).toHaveText('Stop preview');
    await expect.poll(playing).toBe(true);
    expect(clips.has(path)).toBe(true);
    await page.locator('#voice').selectOption('');
    expect(await page.evaluate(() => window.preview.paused)).toBe(true);
  }
  await page.locator('#voice').selectOption('builtin/af_bella');
  await preview.click();
  await expect.poll(playing).toBe(true);
  await page.locator('#make').click(); // there are no words yet, but the sound stops anyway
  expect(await page.evaluate(() => window.preview.paused)).toBe(true);
  expect(outside).toEqual([]);
});

for (const valid of [true, false]) {
  test(`Create handles a recording that finishes opening late (${valid ? 'valid' : 'unreadable'})`, async ({
    page,
  }) => {
    await start(page);
    await idea(page).fill(script);
    await useVoice(page, '');
    await page.evaluate(() => {
      const decode = OfflineAudioContext.prototype.decodeAudioData;
      const wait = new Promise((done) => (window.resumeFile = done));
      OfflineAudioContext.prototype.decodeAudioData = async function (bytes) {
        await wait;
        return decode.call(this, bytes);
      };
    });
    await page
      .locator('#ownfile')
      .setInputFiles(
        valid
          ? 'tests/audio/spoken.mp3'
          : { name: 'bad.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('bad sound') },
      );
    await expect(page.locator('#voicenote')).toHaveText('Opening your file');
    await page.locator('#options').evaluate((options) => (options.open = false));
    await page.locator('#make').click();
    await page.evaluate(() => window.resumeFile());
    if (valid) return expect(page.getByRole('button', { name: 'Save video' })).toBeVisible();
    await expect(page.locator('#voicenote')).toBeVisible(); // the options open, so that somebody sees why
    await expect(page.locator('#voicenote')).toContainText('could not be opened');
    await expect(page.locator('#voice')).toBeFocused();
    await expect(page.locator('body')).toHaveAttribute('data-state', 'write');
  });
}
