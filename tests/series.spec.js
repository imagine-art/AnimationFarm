// A long script as a series of reels, from the switch under the script to the saved files.
import { expect } from '@playwright/test';
import { toLink } from '../src/modules/share/index.js';
import { board, choose, idea, openOptions, test, useVoice, watch } from './directory.js';

const ANIMALS = ['cats', 'dogs', 'owls', 'bees', 'frogs', 'goats', 'crabs', 'foxes'];
const paragraph = (animal, count) =>
  Array.from({ length: count }, (_, i) => `Fact number ${i + 1} about ${animal} is that they sleep a lot.`).join(' ');
const LONG = ANIMALS.map((animal) => paragraph(animal, 6)).join('\n\n'); // more than three minutes
const SHORT = 'Coffee has a fake key. It jams the lock.';

// Stands in for the voice. The first line that it reads fails, and all the others work.
const VOICE = `
  export const LogLevel = {}, env = {}, Tensor = class {};
  export const AutoTokenizer = { from_pretrained: async () => () => ({ input_ids: { size: 9 } }) };
  export const StyleTextToSpeech2Model = {
    from_pretrained: async () => async () => {
      const count = await (await fetch('https://huggingface.co/asked/spoken')).text();
      if (count === '1') throw new Error('simulated inference failure');
      return { waveform: { data: new Float32Array(24000).fill(0.2) }, durations: { data: new Array(64).fill(2) } };
    },
  };`;

const button = (page, name) => page.getByRole('button', { name, exact: true });
const series = (page) => page.getByLabel('Make a series of shorter reels');
const part = (page) => page.getByLabel('Part to make');
const lines = (page) => page.locator('#scenes li').evaluateAll((items) => items.map((item) => item.innerText));

async function open(page, script = LONG) {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await choose(page, 'Stickman');
  await useVoice(page, '');
  await idea(page).fill(script);
}
async function split(page, length = '90') {
  await series(page).check();
  await page.getByLabel('Length of each').selectOption(length);
}
async function ready(page) {
  await expect(button(page, 'Save video')).toBeVisible();
}

test('a long script can become a series, and a short one is left alone', async ({ page }) => {
  const issues = watch(page);
  await open(page, SHORT);
  await expect(page.locator('#count')).toHaveText('9 words, about 5 seconds');
  await expect(page.locator('#series')).toBeHidden();
  await idea(page).fill(LONG);
  await expect(page.locator('#count')).toContainText('The reel will stop at 3 minutes.');
  await expect(series(page)).not.toBeChecked();
  await expect(part(page)).toBeHidden();

  await split(page, '90');
  const count = await part(page).locator('option').count();
  expect(count).toBeGreaterThan(2);
  await expect(page.locator('#count')).toHaveText(new RegExp(`^\\d+ words, about \\d+ minutes in ${count} parts$`));
  await expect(part(page).locator('option').first()).toHaveText(
    new RegExp(`^Part 1 of ${count} · [01]:\\d\\d · Fact number 1 about cats…$`),
  );
  await page.getByLabel('Length of each').selectOption('170');
  expect(await part(page).locator('option').count()).toBeLessThan(count);
  await series(page).uncheck();
  await expect(page.locator('#count')).toContainText('The reel will stop at 3 minutes.');
  expect(issues).toEqual([]);
});

test('the parts together hold every line, and the next one is made from the finished reel', async ({ page }) => {
  await open(page);
  await split(page);
  const count = await part(page).locator('option').count();
  const seen = [];
  await button(page, 'Create video').click();
  for (let i = 1; i <= count; i++) {
    await ready(page);
    seen.push(...(await lines(page)));
    const next = button(page, `Make part ${i + 1} of ${count}`);
    if (i === count) await expect(page.locator('#next-part')).toBeHidden();
    else await next.click();
    if (i < count) await expect(part(page)).toHaveValue(String(i));
    if (i < count) await expect(page.locator('body')).toHaveAttribute('data-state', 'done');
    if (i < count) await expect.poll(async () => (await lines(page))[0]).not.toBe(seen.at(-(await lines(page)).length));
  }
  const text = seen.join(' ');
  for (const animal of ANIMALS)
    for (let i = 1; i <= 6; i++) expect(text).toContain(`Fact number ${i} about ${animal} is`);
  expect(seen).toHaveLength(ANIMALS.length * 6);
  await button(page, 'Change the words').click();
  await expect(idea(page)).toHaveValue(LONG);
});

test('a swapped picture stays with its part, also after a reload', async ({ page }) => {
  await open(page);
  await split(page);
  await part(page).selectOption('1');
  await button(page, 'Create video').click();
  await ready(page);
  const first = page.locator('#scenes li').first();
  await first.locator('.pic').first().click();
  await first.getByLabel('Search pictures').fill('rocket');
  const hit = first.locator('.hits button').first();
  const name = await hit.getAttribute('aria-label');
  await hit.click();
  const swapped = expect.stringContaining(name);
  const label = () => first.locator('.pic').first().getAttribute('aria-label');
  await expect.poll(label).toEqual(swapped);

  await button(page, 'Change the words').click();
  await part(page).selectOption('0');
  await button(page, 'Create video').click();
  await ready(page);
  await expect.poll(label).not.toEqual(swapped);
  await page.locator('#next-part').click();
  await expect.poll(label).toEqual(swapped);

  await page.waitForTimeout(1000); // the draft is saved a moment after the last change
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue(LONG);
  await expect(part(page)).toHaveValue('1');
  await button(page, 'Create video').click();
  await ready(page);
  await expect.poll(label).toEqual(swapped);
});

test('the video and its link say which part it is, unless that is switched off', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await split(page);
  const count = await part(page).locator('option').count();
  await part(page).selectOption('1');
  const drawn = () =>
    page.evaluate(async () => {
      const { width } = document.querySelector('#reel');
      const context = document.querySelector('#reel').getContext('2d');
      return Array.from(context.getImageData(0, 170, width, 90).data).join();
    });
  const linkFor = async () => {
    await ready(page);
    await button(page, 'Copy a link to this reel').click();
    await expect(button(page, 'Link copied')).toBeVisible();
    return page.evaluate(() => navigator.clipboard.readText());
  };
  await button(page, 'Create video').click();
  const link = await linkFor();
  await page.locator('#pause').click();
  const seek = (page) => page.getByLabel('Reel position').fill('3');
  await seek(page);
  const labelled = await drawn();
  await button(page, 'Change the words').click();
  await page.getByLabel('Show the part number in the video').uncheck();
  await button(page, 'Create video').click();
  const plain = await linkFor();
  await page.locator('#pause').click();
  await seek(page);
  expect(await drawn()).not.toBe(labelled);

  const partOf = (address) =>
    page.evaluate(async (hash) => {
      const bytes = Uint8Array.from(atob(hash.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return (await new Response(stream).json()).n;
    }, address.split('#r=')[1]);
  expect(await partOf(link)).toEqual([2, count]);
  expect(await partOf(plain)).toBeUndefined();
  const guest = await context.newPage();
  await guest.goto(link);
  await guest.waitForFunction(() => window.ready);
  await expect(button(guest, 'Make your own')).toBeVisible();
  await expect(guest.locator('#transcript')).toContainText('Fact number');
  await expect(guest.locator('#next-part')).toBeHidden();
});

test('all parts are made and saved with one press', async ({ page }) => {
  test.setTimeout(240_000);
  const script = [paragraph('cats', 12), paragraph('dogs', 12)].join('\n\n');
  await open(page, script);
  await split(page, '60');
  const count = await part(page).locator('option').count();
  const names = [];
  page.on('download', (download) => names.push(download.suggestedFilename()));
  await button(page, count === 2 ? 'Make and save both parts' : `Make and save all ${count} parts`).click();
  const dialog = page.getByRole('dialog', { name: 'Your series' });
  await expect(dialog.locator('li')).toHaveCount(count);
  await expect(dialog.locator('#series-say')).toContainText('parts are in your downloads.', {
    timeout: 220_000,
  });
  await expect.poll(() => names.length).toBe(count);
  names.forEach((name, i) =>
    expect(name).toMatch(new RegExp(`^animationfarm-part-${i + 1}-fact-number-\\d+-about\\.(mp4|webm)$`)),
  );
  const again = page.waitForEvent('download');
  await dialog.getByRole('link', { name: 'Save part 1 again' }).click();
  expect((await again).suggestedFilename()).toBe(names[0]);
});

test('when the voice does not load, the series stops and can go on later', async ({ page }) => {
  const headers = { 'access-control-allow-origin': '*' };
  let reads = 0;
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => null } }),
  );
  await page.route('https://cdn.jsdelivr.net/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', headers, body: VOICE }),
  );
  await page.route('https://huggingface.co/**', (route) => {
    const asked = route.request().url().endsWith('/asked/spoken');
    if (asked) reads++;
    return route.fulfill({ headers, body: asked ? String(reads) : Buffer.alloc(510 * 256 * 4) });
  });
  await open(page);
  await split(page);
  await useVoice(page, 'builtin/af_bella');
  await page.locator('#series-all').click();
  const dialog = page.getByRole('dialog', { name: 'Your series' });
  await expect(dialog.locator('#series-say')).toHaveText(
    'The voice did not load. Check your connection and try again, or choose No voice.',
  );
  await expect(dialog.locator('li').first()).toContainText('Not finished');
  await button(dialog, 'Try again').click();
  await expect(dialog.locator('li').first()).toContainText('Saving, '); // the voice was read this time
});

test('closing the window stops the series', async ({ page }) => {
  await open(page);
  await split(page, '60');
  const names = [];
  page.on('download', (download) => names.push(download.suggestedFilename()));
  await page.locator('#series-all').click();
  const dialog = page.getByRole('dialog', { name: 'Your series' });
  await expect(dialog.locator('li').first()).toContainText('Saving, ');
  await button(dialog, 'Close').click();
  await expect(dialog).toBeHidden();
  await page.waitForTimeout(1500);
  expect(names).toEqual([]);
  await expect(idea(page)).toHaveValue(LONG);
});

test("the person's own audio reads one part, and the next part asks for its own", async ({ page }) => {
  await open(page);
  await split(page);
  await expect(page.locator('#series-all')).toBeVisible();
  await openOptions(page);
  await page.locator('#ownfile').setInputFiles('tests/audio/spoken.mp3');
  await expect(page.locator('#voicenote')).toContainText('Your reel uses');
  await expect(page.locator('#series-all')).toBeHidden();
  await button(page, 'Create video').click();
  await ready(page);
  await page.locator('#next-part').click();
  await expect(button(page, 'Create video')).toBeVisible();
  await expect(part(page)).toHaveValue('1');
  await expect(page.locator('#voicenote')).toContainText('Your audio was for part 1.');
  await expect(page.locator('#voice')).toHaveValue('');
});

test('Clear and a shared reel leave the series', async ({ page }) => {
  const link = await toLink({ script: LONG, look: 'stickman', swaps: [] });
  await open(page);
  await split(page);
  await button(page, 'Clear').click();
  await expect(page.locator('#series')).toBeHidden();
  await idea(page).fill(LONG);
  await expect(series(page)).toBeVisible();
  await expect(series(page)).not.toBeChecked();

  await split(page);
  await page.evaluate((hash) => (location.hash = hash), link);
  await expect(button(page, 'Make your own')).toBeVisible();
  await button(page, 'Make your own').click();
  await expect(idea(page)).toHaveValue(LONG);
  await expect(series(page)).not.toBeChecked();
});

test('layout: the series panel fits on a small screen', async ({ page }) => {
  await open(page);
  await split(page);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    const panel = await page.locator('#series').boundingBox();
    for (const inside of ['#series-length', '#series-part', '#series-all']) {
      const box = await page.locator(inside).boundingBox();
      expect(box.x, `${inside} at ${width}`).toBeGreaterThanOrEqual(panel.x);
      expect(box.x + box.width, `${inside} at ${width}`).toBeLessThanOrEqual(panel.x + panel.width);
      expect(box.height, `${inside} at ${width}`).toBeGreaterThanOrEqual(40);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
