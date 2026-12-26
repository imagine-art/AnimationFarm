// AI video, with a pretend ImagineArt. No test ever talks to the real one.
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { board, idea, test, useVoice } from './directory.js';

const CLIP = fs.readFileSync(new URL('./clip.mp4', import.meta.url));
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const cost = { 'minimax-h3-turbo': { base: 1, factors: { resolution: { values: { '768P': 5 } } } } };

// answer(n) decides what happens to the n-th clip: a status code, or 'lost' for a broken connection.
async function pretend(page, { answer = () => 200, wait = 0, progress = () => 'completed' } = {}) {
  const sent = [];
  await page.route('https://api.imagine.art/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    if (request.url().endsWith('/cost')) return route.fulfill({ headers, json: { data: { 'video/generate': cost } } });
    // A POST starts a clip and costs credits. The library then asks with GET whether it is ready.
    const submitting = request.method() === 'POST';
    if (submitting) sent.push({ key: request.headers().authorization, body: request.postDataJSON() });
    const id = submitting ? `clip-${sent.length}` : new URL(request.url()).pathname.split('/').at(-2);
    const status = submitting ? await answer(sent.length) : 200;
    if (wait) await new Promise((done) => setTimeout(done, wait));
    if (status === 'lost') return route.abort();
    if (status !== 200)
      return route.fulfill({ status, headers, json: { status: 'error', error: 'no', message: 'no' } });
    const state = submitting ? 'pending' : progress(id);
    const data = { id, status: state, images: [], videos: [{ url: 'https://asset.imagine.art/clip.mp4' }] };
    return route.fulfill({ headers, json: { status: 'success', data } });
  });
  await page.route('https://asset.imagine.art/**', (route) =>
    route.fulfill({ headers, contentType: 'video/mp4', body: CLIP }),
  );
  return sent;
}
const TWO = 'Coffee has a fake key that jams the little lock. The dog ran all the way home in the rain.';
const studio = (page) => page.locator('#studio');
async function open(page, script = TWO) {
  await page.goto(board('Cinematic'));
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill(script);
  await expect(page.locator('#plan')).toContainText('It uses credits from your ImagineArt account');
  await page.locator('#make').click(); // nobody has to know that this style needs a video tool. The board asks for it
  await expect(studio(page)).toBeVisible();
  await expect(page.locator('#cost')).toContainText('credits');
  await page.getByLabel('Your ImagineArt key').fill('secret-key');
}
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const question = (page) => page.locator('#spend');
const create = async (page) =>
  page.locator((await studio(page).getAttribute('open')) !== null ? '#usefilm' : '#make').click();
async function shoot(page) {
  await create(page);
  await expect(question(page)).toHaveAttribute('open'); // the one from before can still be seen while it fades away
  const words = await page.locator('#spendtext').textContent();
  await press(page, 'Yes, make the video');
  return Number(words.match(/use (\d+) credits/)[1]);
}

test('nothing is spent when the person says no to the price', async ({ page }) => {
  const sent = await pretend(page);
  await open(page);
  for (const no of [() => press(page, 'No'), () => page.keyboard.press('Escape')]) {
    await create(page);
    await expect(question(page)).toHaveAttribute('open');
    await expect(page.locator('#spendtext')).toHaveText(
      /^ImagineArt will use \d+ credits \(\$\d+\.\d\d\) from your account\. Make the video\?$/,
    );
    await no();
    await expect(page.locator('#make')).toBeVisible();
  }
  expect(sent).toEqual([]);
});

test('AI clips become one saved reel, and the key is kept nowhere', async ({ page }) => {
  const sent = await pretend(page);
  const logs = [];
  page.on('console', (m) => logs.push(m.text()));
  await open(page);
  await shoot(page);
  await expect(page.getByRole('button', { name: 'Save video' })).toBeVisible();
  expect(sent.length).toBe(2);
  expect(sent[0].key).toBe('Bearer secret-key');
  expect(sent[0].body.input.aspect_ratio).toBe('9:16');
  expect(sent[0].body.input.prompt).toMatch(/^Cinematic\. /); // the style says how it should look
  await expect(page.locator('#swap')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Copy a link to this reel' })).toBeHidden();
  const kept = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href]),
  );
  expect(kept + logs.join()).not.toContain('secret-key');
  const download = page.waitForEvent('download');
  await press(page, 'Save video');
  expect(fs.statSync(await (await download).path()).size).toBeGreaterThan(50_000);
});

const STOPS = 'ImagineArt could not finish the video. Try again to pick up your saved clips.';
const UNCERTAIN = 'ImagineArt may have accepted a clip before the connection ended.';
for (const [name, answer, words] of [
  ['a wrong key', () => 401, 'ImagineArt did not accept that key.'],
  ['too few credits', () => 402, 'Your ImagineArt account needs more credits.'],
  ['a lost connection', () => 'lost', UNCERTAIN],
])
  test(`${name} gets its own message, and the key is not in it`, async ({ page }) => {
    test.slow();
    const logs = [];
    page.on('console', (m) => logs.push(m.text()));
    await pretend(page, { answer });
    await open(page);
    await shoot(page);
    await expect(page.locator('#cost')).toContainText(words, { timeout: 60_000 });
    expect(logs.join() + (await page.locator('body').textContent())).not.toContain('secret-key');
  });

test('when one clip fails, trying again pays only for that clip', async ({ page }) => {
  let broken = true;
  const sent = await pretend(page, {
    answer: () => (broken && sent.at(-1).body.input.prompt.includes('dog') ? 422 : 200),
  });
  await open(page);
  const first = await shoot(page);
  await expect(page.locator('#cost')).toHaveText(STOPS);
  broken = false;
  const before = sent.length;
  const second = await shoot(page);
  await expect(page.getByRole('button', { name: 'Save video' })).toBeVisible();
  expect(second).toBeLessThan(first);
  expect(sent.length - before).toBe(1);
});

test('refresh keeps an accepted clip and only quotes the missing one', async ({ page }) => {
  let broken = true;
  const sent = await pretend(page, {
    answer: () => (broken && sent.at(-1).body.input.prompt.includes('dog') ? 422 : 200),
  });
  await open(page);
  const first = await shoot(page);
  await expect(page.locator('#cost')).toHaveText(STOPS);
  const before = sent.length;
  broken = false;

  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue(TWO);
  await expect(page.locator('#voice')).toHaveValue('');
  await page.locator('#make').click();
  const key = page.getByLabel('Your ImagineArt key');
  await expect(key).toHaveValue('');
  await key.fill('secret-key');
  const second = await shoot(page);
  await expect(page.getByRole('button', { name: 'Save video' })).toBeVisible();
  const [missing] = sent.slice(before);
  expect(second).toBe(5 * missing.body.input.duration);
  expect(second).toBeLessThan(first);
  expect(sent.slice(before).map(({ body }) => body.input.prompt)).toEqual([expect.stringContaining('The dog ran')]);
});

test('refresh while ImagineArt is working recovers both clips with zero new orders', async ({ page }) => {
  let processing = true;
  const polled = [];
  const sent = await pretend(page, {
    progress: (id) => {
      polled.push(id);
      return processing ? 'processing' : 'completed';
    },
  });
  await open(page);
  await shoot(page);
  await expect.poll(() => new Set(polled).size).toBe(2);
  const before = polled.length;
  page.on('dialog', (dialog) => dialog.accept());
  await page.reload();
  processing = false;
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue(TWO);
  await page.locator('#make').click();
  await expect(page.locator('#cost')).toContainText('recover your clips without spending credits');
  await page.getByLabel('Your ImagineArt key').fill('secret-key');
  await create(page);
  await expect(page.getByRole('button', { name: 'Save video' })).toBeVisible();
  await expect(question(page)).not.toHaveAttribute('open');
  expect(sent).toHaveLength(2);
  expect(new Set(polled.slice(before))).toEqual(new Set(polled.slice(0, before)));
});

test('refresh during submission never sends another paid request for an unconfirmed clip', async ({ page }) => {
  const pending = Promise.withResolvers();
  const sent = await pretend(page, {
    answer: async () => {
      await pending.promise;
      return 200;
    },
  });
  try {
    await open(page);
    await shoot(page);
    await expect.poll(() => sent.length).toBe(2);
    page.on('dialog', (dialog) => dialog.accept());
    await page.reload();
    pending.resolve();
    await page.waitForFunction(() => window.ready);
    await page.locator('#make').click();
    await expect(page.locator('#cost')).toContainText(UNCERTAIN);
    await page.getByLabel('Your ImagineArt key').fill('secret-key');
    await create(page);
    await expect(page.locator('#studio[open] #cost')).toContainText(UNCERTAIN);
    await expect(question(page)).not.toHaveAttribute('open');
    expect(sent).toHaveLength(2);
  } finally {
    pending.resolve();
  }
});

test('Stop leaves the clips behind and warns before the tab closes', async ({ page }) => {
  await pretend(page, { wait: 3000 });
  await open(page);
  await shoot(page);
  await expect(page.locator('#say')).toContainText('ImagineArt is making your clips.');
  const guarded = () => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await guarded()).toBe(true);
  await press(page, 'Stop');
  await expect(page.locator('#cost')).toContainText('Stopped.');
  expect(await guarded()).toBe(false);
});

test('a script that grew past 60 seconds is refused before anything is spent', async ({ page }) => {
  const sent = await pretend(page);
  await open(page);
  await page.keyboard.press('Escape');
  await idea(page).fill('The dog ran all the way home because it was very hungry. '.repeat(20));
  await page.locator('#make').click();
  await expect(page.locator('#cost')).toHaveText(/^AI video works up to 60 seconds\. Your script is about \d+\.$/);
  expect(sent).toEqual([]);
});

test('Try again requotes the unfinished work and waits for another yes', async ({ page }) => {
  const sent = await pretend(page, { answer: () => 422 });
  await open(page);
  await shoot(page);
  await expect(page.locator('#cost')).toHaveText(STOPS);
  const before = sent.length;
  await press(page, 'Try again');
  await expect(question(page)).toBeVisible();
  await press(page, 'No');
  await expect(page.locator('#make')).toBeVisible();
  expect(sent.length).toBe(before);
});

test('an idea is enough: the script is written first, and then the price is asked', async ({ page }) => {
  const sent = await pretend(page);
  await page.route('https://api.deepseek.com/**', (route) => {
    const first = !route.request().postData()?.includes('1. ');
    const content = first ? 'The sea is loud. The lamp still burns.' : 'no pictures';
    return route.fulfill({ headers, json: { choices: [{ message: { content } }] } });
  });
  await page.goto(board('Cinematic'));
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('The last lighthouse keeper');
  await page.locator('#make').click();
  await expect(page.locator('#cost')).toHaveText('You see the exact price before anything is spent.');
  await page.getByLabel('Your ImagineArt key').fill('secret-key');
  await page.locator('#usefilm').click();
  await expect(page.locator('#writer')).toBeVisible();
  await page.getByText('Use an API key').click();
  await page.getByLabel('Your DeepSeek key').fill('another-key');
  await press(page, 'Use this key');
  await expect(question(page)).toBeVisible();
  expect(sent).toEqual([]);
  await press(page, 'Yes, make the video');
  await expect(page.getByRole('button', { name: 'Save video' })).toBeVisible();
  expect(sent.map(({ body }) => body.input.prompt).join()).toContain('The lamp still burns');
});
