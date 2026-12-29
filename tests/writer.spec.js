// From an idea to a script, with pretend AI services. No test ever talks to a real one.
import { createHash } from 'node:crypto';
import { expect } from '@playwright/test';
import { requestText } from '../src/modules/writer/index.js';
import { board, choose, copies, idea, outsideOf, test, useVoice } from './directory.js';

const KEY = 'sk-secret-key-123';
const IDEA = 'Why do cats purr?';
const ANSWER = 'Here is your script:\n\n1. Why does **coffee** wake you up?\n2. The dog ran home. 🐶';
const CLEAN = 'Why does coffee wake you up?\nThe dog ran home.';
const BUSY = 'The free AI service is busy. Try again in a minute, or use another way below.';
const REFUSED = 'That key did not work. Check it and try again.';
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

const dialog = (page) => page.locator('#writer');
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const create = (page) => page.locator('#make').click();
const made = (page) => expect(page.getByRole('button', { name: 'Save video' })).toBeVisible();
const answer = (page) => page.getByLabel('Paste the answer here');
const words = (page) => page.locator('#writersay');

async function start(page, { path = board(), text = IDEA } = {}) {
  await page.goto(path);
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill(text);
}
// Until the board asks who writes the script.
async function open(page, options) {
  await start(page, options);
  await create(page);
  await expect(dialog(page)).toBeVisible();
}
// Everything the page could leave a key in. What it wrote to the console is collected from the start.
function watch(page) {
  const logs = [];
  page.on('console', (m) => logs.push(m.text()));
  page.on('pageerror', (e) => logs.push(`${e.message} ${e.stack}`));
  return async () =>
    JSON.stringify([
      logs,
      await page.evaluate(() => [
        { ...localStorage },
        { ...sessionStorage },
        document.cookie,
        location.href,
        document.body.innerText,
        document.documentElement.outerHTML,
        [...document.querySelectorAll('input, textarea')].map((field) => field.value),
      ]),
    ]);
}

// A service that writes scripts. reply(n) decides about the n-th request: text, a status code or 'lost'.
async function pretendWriter(page, host, reply) {
  const sent = [];
  await page.route(`https://${host}/**/completions`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    sent.push({ key: request.headers().authorization, body: request.postDataJSON() });
    const what = await reply(sent.length, request.postDataJSON());
    if (what === 'lost') return route.abort();
    if (typeof what === 'number')
      return route.fulfill({ status: what, headers, json: { error: { message: `Your key ${KEY} is wrong` } } });
    return route.fulfill({ headers, json: { choices: [{ message: { content: what } }] } });
  });
  return sent;
}
const writes = (n) => (n === 1 ? ANSWER : 'no pictures');
async function useDeepSeek(page) {
  await page.getByText('Use an API key').click();
  await page.getByLabel('Your DeepSeek key').fill(KEY);
  await press(page, 'Use this key');
}
async function byHand(page, text = ANSWER) {
  if (!(await answer(page).isVisible())) await page.getByText('Use another AI chat').click();
  await answer(page).fill(text);
  await press(page, 'Create video with this script');
}

// OpenRouter's own page, where the person says yes or no, and the address that gives the key.
async function pretendOpenRouter(page, { reply = writes, exchange = 200, change = (back) => back } = {}) {
  const seen = { asked: [], codes: [] };
  await page.route('https://openrouter.ai/auth?**', (route) => {
    const asked = Object.fromEntries(new URL(route.request().url()).searchParams);
    seen.asked.push(asked);
    const back = change(`${asked.callback_url}?code=one-time-code&state=${asked.state}`, asked);
    const body = `<a href="${back}">Authorize</a> <a href="${asked.callback_url}?error=access_denied">Deny</a>`;
    return route.fulfill({ contentType: 'text/html', body });
  });
  await page.route('https://openrouter.ai/api/v1/auth/keys', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    seen.codes.push(route.request().postDataJSON());
    if (exchange === 'lost') return route.abort();
    return route.fulfill({ status: exchange, headers, json: exchange === 200 ? { key: KEY } : { error: 'no' } });
  });
  seen.sent = await pretendWriter(page, 'openrouter.ai', reply);
  return seen;
}
async function goToOpenRouter(page) {
  await press(page, 'Continue with OpenRouter');
  await expect(page.getByText('Authorize')).toBeVisible();
}

test('with another AI chat: copy the request, paste the answer, and no outside address is called', async ({
  page,
  baseURL,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const outside = outsideOf(page, baseURL);
  await open(page);
  await expect(page.locator('#topic')).toHaveText(IDEA);
  await page.getByText('Use another AI chat').click();
  await press(page, 'Copy the request');
  await expect(page.locator('#copy')).toHaveText('Copied. Now paste it into a chat');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replaceAll('\r\n', '\n')).toBe(requestText({ topic: 'Why do cats purr?' })); // Windows adds the \r
  await byHand(page);
  await made(page); // the video goes on by itself
  await expect(page.locator('#scenes li')).toHaveCount(2);
  await press(page, 'Change the words');
  await expect(idea(page)).toHaveValue(CLEAN);
  expect(outside).toEqual([]);
});

test('an empty answer never wipes the words on the board, and HTML in an answer stays text', async ({ page }) => {
  await open(page);
  for (const nothing of ['', '# Only a title']) {
    await byHand(page, nothing);
    await expect(answer(page)).toBeFocused();
    await expect(idea(page)).toHaveValue(IDEA);
  }
  await byHand(page, '<img src=x onerror=alert(1)> Buy now.');
  await made(page);
  await expect(page.locator('img[src=x]')).toHaveCount(0);
});

test('somebody’s own words can be read as they are, and a whole script is never asked about', async ({
  page,
  baseURL,
}) => {
  const outside = outsideOf(page, baseURL);
  await open(page);
  await press(page, 'Read my words as they are');
  await made(page);
  await expect(page.locator('#scenes li').first()).toContainText(IDEA);
  await press(page, 'Change the words');
  await expect(page.locator('#count')).toHaveText(/^4 words/);
  await idea(page).fill('Cats purr when they are calm. It also helps them heal.');
  await create(page);
  await made(page);
  expect(outside).toEqual([]);
});

test('the editor only suggests a writer for the topic, keeping a letter grade in a script', async ({ page }) => {
  await start(page, { path: board('Stickman'), text: 'How the U.S. Army trains medics' });
  await expect(page.locator('#plan')).toContainText('write the script');
  const script = 'I earned a B. The next term was harder';
  await idea(page).fill(script);
  await expect(page.locator('#plan')).not.toContainText('write the script');
  await create(page);
  await made(page);
  await expect(page.locator('#scenes .line')).toHaveText(['I earned a B.', 'The next term was harder']);
});

test('the AI in the browser writes without asking anything', async ({ page }) => {
  await page.addInitScript((text) => {
    window.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({ prompt: async (asked) => (window.asked = asked) && text, destroy() {} }),
    };
  }, ANSWER);
  await start(page);
  await create(page);
  await made(page);
  await expect(dialog(page)).toBeHidden();
  expect(await page.evaluate(() => window.asked)).toContain(`about: ${IDEA}`);
  await press(page, 'Change the words');
  await expect(idea(page)).toHaveValue(CLEAN);
});

test('the browser first downloads its AI, and when it fails the other ways are there', async ({ page }) => {
  await page.addInitScript(() => {
    window.LanguageModel = {
      availability: async () => 'downloadable',
      create: ({ monitor }) =>
        new Promise((_, no) => {
          const news = new EventTarget();
          monitor(news);
          news.dispatchEvent(new ProgressEvent('downloadprogress', { loaded: 0.4, total: 1 }));
          window.breakIt = () => no(new DOMException('no space', 'NetworkError'));
        }),
    };
  });
  await open(page); // it never starts a large download by itself
  await expect(page.locator('#ownai-note')).toHaveText(
    'Free and private. Your browser downloads it first, which can take a while.',
  );
  await press(page, 'Use the AI in this browser');
  await expect(page.locator('#say')).toHaveText('Getting the AI of your browser ready, 40%');
  await page.evaluate(() => window.breakIt());
  await expect(words(page)).toHaveText(BUSY);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with OpenRouter' })).toBeVisible();
  await byHand(page);
  await made(page);
});

test('without a usable AI in the browser the dialog never mentions one', async ({ page }) => {
  await page.addInitScript(() => (window.LanguageModel = { availability: async () => 'unavailable' }));
  await open(page);
  await expect(page.getByRole('button', { name: 'Use the AI in this browser' })).toBeHidden();
  await expect(dialog(page).locator('.big:visible')).toHaveText(['Continue with OpenRouter']);
});

test('a DeepSeek key writes the script while the video is made, and is found nowhere', async ({ page }) => {
  const kept = watch(page);
  const sent = await pretendWriter(page, 'api.deepseek.com', writes);
  await open(page);
  await expect(dialog(page)).toContainText(
    'Your idea goes straight from your browser to the service you choose. We never see it or your key.',
  );
  await page.getByText('Use an API key').click();
  await press(page, 'Use this key');
  await expect(page.getByLabel('Your DeepSeek key')).toBeFocused(); // it is still empty
  await page.keyboard.type(KEY);
  expect(sent).toEqual([]);
  await page.keyboard.press('Enter');
  await made(page);
  expect(sent[0].key).toBe(`Bearer ${KEY}`);
  expect(sent[0].body.model).toBe('deepseek-flash');
  await press(page, 'Change the words');
  await expect(idea(page)).toHaveValue(CLEAN);
  expect(await kept()).not.toContain(KEY);

  // From now on it writes without a question.
  await idea(page).fill('Why do dogs bark?');
  await expect(page.locator('#plan')).toContainText('less than one cent from your DeepSeek balance');
  await create(page);
  await made(page);
  expect(sent.at(-1).key).toBe(`Bearer ${KEY}`);
});

for (const [what, reply, message] of [
  ['refused', () => 401, REFUSED],
  ['forbidden', () => 403, REFUSED],
  ['out of money', () => 402, REFUSED],
  ['too busy', () => 429, BUSY],
  ['broken', () => 503, BUSY],
  ['offline', () => 'lost', BUSY],
  ['silent', () => '', BUSY],
])
  test(`when a service is ${what}, the page says so and another way works`, async ({ page }) => {
    const kept = watch(page);
    await pretendWriter(page, 'api.deepseek.com', reply);
    await open(page);
    await useDeepSeek(page);
    await expect(dialog(page).locator('.said:not(:empty):visible')).toHaveText([message]);
    if (message === REFUSED) await expect(page.getByLabel('Your DeepSeek key')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ visible: message === BUSY });
    expect(await kept()).not.toContain(KEY);
    await expect(idea(page)).toHaveValue(IDEA);
    await byHand(page);
    await made(page);
  });

test('no answer in 60 seconds, and Stop ends the writing', async ({ page }) => {
  await page.clock.install();
  let finish;
  const sent = await pretendWriter(page, 'api.deepseek.com', () => new Promise((done) => (finish = done)));
  await open(page);
  await useDeepSeek(page);
  await expect(page.locator('#say')).toHaveText('Writing your script');
  await expect.poll(() => sent.length).toBe(1);
  await page.clock.fastForward(61_000); // skip the frames while the request times out
  await expect(words(page)).toHaveText(BUSY);
  finish('lost');

  await press(page, 'Try again');
  await expect(page.locator('#say')).toHaveText('Writing your script');
  await expect.poll(() => sent.length).toBe(2);
  await press(page, 'Stop');
  await expect(page.locator('#make')).toBeVisible();
  finish(ANSWER);
  await page.clock.fastForward(1000);
  await expect(idea(page)).toHaveValue(IDEA);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'write');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

// What the browser still keeps, apart from the draft of the words and what the side shows, which are there on purpose.
const leftovers = (page) =>
  page.evaluate(() =>
    [...Object.keys(sessionStorage), ...Object.keys(localStorage)].filter(
      (name) => !['pedia.draft', 'cfp-frame'].includes(name),
    ),
  );

for (const folder of ['/editor.html', '/AnimationFarm/editor.html'])
  test(`OpenRouter connects and the video goes on by itself, at ${folder}`, async ({ page, baseURL }) => {
    if (folder !== '/editor.html')
      await page.route('**/AnimationFarm/**', (route) =>
        route.continue({ url: route.request().url().replace('/AnimationFarm/', '/') }),
      );
    const kept = watch(page);
    const seen = await pretendOpenRouter(page);
    await start(page, { path: folder + new URL(board('Stickman'), baseURL).search });
    await useVoice(page, '');
    await page.locator('#music').selectOption('none');
    await create(page);
    await goToOpenRouter(page);
    expect(seen.asked[0].callback_url).toBe(baseURL + folder);
    expect(seen.asked[0].code_challenge_method).toBe('S256');
    await page.getByText('Authorize').click();

    await made(page);
    await expect(page).toHaveURL(new RegExp(`^${baseURL}${folder}\\?category=ct_\\w+$`)); // the code is gone
    expect(seen.codes).toHaveLength(1);
    const { code, code_verifier: verifier } = seen.codes[0];
    expect(code).toBe('one-time-code');
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(seen.asked[0].code_challenge);
    expect(seen.sent[0].key).toBe(`Bearer ${KEY}`);
    expect(seen.sent[0].body.model).toBe('openrouter/free');
    await press(page, 'Change the words');
    await expect(idea(page)).toHaveValue(CLEAN);
    await copies(page, 'Stickman');
    await expect(page.locator('#music')).toHaveValue('none');
    await expect(page.locator('#connected')).toContainText('OpenRouter writes your scripts.');
    const found = await kept();
    for (const secret of [KEY, verifier, 'one-time-code']) expect(found).not.toContain(secret);
    expect(await leftovers(page)).toEqual([]);
  });

test('the voice that somebody chose is still there after OpenRouter', async ({ page }) => {
  await pretendOpenRouter(page, { exchange: 403 });
  await start(page, { path: board('Clay') });
  await useVoice(page, 'builtin/bf_emma');
  await create(page);
  await goToOpenRouter(page);
  await page.getByText('Authorize').click();
  await expect(words(page)).toHaveText(BUSY);
  await expect(page.locator('#voice')).toHaveValue('builtin/bf_emma');
});

for (const on of [true, false])
  test(`captions that are ${on ? 'styled' : 'off'} and the end line stay as chosen after OpenRouter`, async ({
    page,
  }) => {
    await pretendOpenRouter(page);
    await start(page, { text: 'The dog ran home.' });
    await create(page);
    await made(page);
    await page.locator('[data-step="export"]').click();
    if (on) await press(page, 'Clean box');
    else await page.locator('#captions').uncheck();
    await page.locator('#endline').uncheck();
    await press(page, 'Change the words');
    await idea(page).fill(IDEA);
    await create(page);
    await goToOpenRouter(page);
    await page.getByText('Authorize').click();
    await made(page);
    await expect(page.locator('#endline')).not.toBeChecked();
    await expect(page.locator('#captions')).toBeChecked({ checked: on });
    await expect(page.locator('#caption-position')).toHaveValue(on ? 'bottom' : 'top');
    await expect(page.locator('#caption-background')).toHaveValue(on ? 'dark' : 'none');
  });

for (const [what, options] of [
  ['a refused code', { exchange: 403 }],
  ['a lost connection', { exchange: 'lost' }],
  ['somebody else’s code', { change: (_, { callback_url: back }) => `${back}?code=foreign&state=foreign` }],
  ['another error', { change: (_, { callback_url: back }) => `${back}?error=server_error` }],
])
  test(`coming back from OpenRouter with ${what} keeps the words on the board`, async ({ page, baseURL }) => {
    const seen = await pretendOpenRouter(page, options);
    await open(page);
    await goToOpenRouter(page);
    await page.getByText('Authorize').click();
    await expect(words(page)).toHaveText(BUSY);
    await expect(page).toHaveURL(new RegExp(`^${baseURL}/editor.html\\?category=ct_\\w+$`));
    await expect(idea(page)).toHaveValue(IDEA);
    await expect(page.getByRole('button', { name: 'Continue with OpenRouter' })).toBeVisible();
    expect(await leftovers(page)).toEqual([]);
    if (options.change) expect(seen.codes).toEqual([]);
  });

test('saying no to OpenRouter, or pressing Back, keeps the words and shows no error', async ({ page }) => {
  await pretendOpenRouter(page);
  for (const leave of [() => page.getByText('Deny').click(), () => page.goBack()]) {
    await open(page);
    await goToOpenRouter(page);
    await leave();
    await expect(idea(page)).toHaveValue(IDEA);
    await expect(page.getByRole('button', { name: 'Continue with OpenRouter' })).toBeVisible();
    await expect(words(page)).toHaveText('');
    expect(await leftovers(page)).toEqual([]);
  }
});

test('a link with a foreign code opens the normal board and sends nothing', async ({ page, baseURL }) => {
  const seen = await pretendOpenRouter(page);
  await page.goto('/editor.html?code=foreign&state=x');
  await page.waitForFunction(() => window.ready);
  expect(page.url()).toBe(`${baseURL}/editor.html`);
  await expect(dialog(page)).toBeHidden();
  expect(seen.codes).toEqual([]);
});

test.describe('with the helper for several processor cores', () => {
  test.use({ serviceWorkers: 'allow' });
  test('the page does not load once more after OpenRouter, because the key would be gone', async ({ page }) => {
    // The computer is still finding out what it can do when the person leaves, and is quick when they come back.
    await page.addInitScript(() => {
      const wait = location.search.includes('code=') ? 0 : 60_000;
      const requestAdapter = () => new Promise((done) => setTimeout(done, wait, null));
      Object.defineProperty(navigator, 'gpu', { value: { requestAdapter } });
    });
    await pretendOpenRouter(page);
    await open(page);
    await goToOpenRouter(page);
    const loads = [];
    page.on('load', () => loads.push(page.url()));
    await page.getByText('Authorize').click();
    await made(page);
    await page.waitForTimeout(2000);
    expect(loads).toHaveLength(1);
  });
});

// ---------- pictures ----------
const LINES = 'Why does coffee wake you up?\nThe dog ran home.\nThat is the end of it.';
const icons = (page, line) => page.locator('#scenes li').nth(line).locator('.pic[aria-label^=Change]');

test('a connected AI picks the pictures for the script it wrote, and unknown names are dropped', async ({ page }) => {
  const reply = (n) => (n === 1 ? LINES : '[["brain","no-such-picture"],["moon"],[]]');
  const sent = await pretendWriter(page, 'api.deepseek.com', reply);
  await open(page, { path: board('Pixel') });
  await useDeepSeek(page);
  await made(page);
  expect(sent).toHaveLength(2);
  const asked = sent[1].body.messages[0].content;
  expect(asked).toContain('2. The dog ran home.');
  await expect(icons(page, 0)).toHaveCount(1);
  await expect(icons(page, 0)).toHaveAttribute('aria-label', 'Change the brain picture');
  await expect(icons(page, 1)).toHaveAttribute('aria-label', 'Change the moon picture');

  // A swap by the person stays, also after the words changed.
  await icons(page, 0).click();
  await page.getByLabel('Search pictures').fill('rocket');
  await page.getByRole('button', { name: 'rocket', exact: true }).click();
  await press(page, 'Change the words');
  await idea(page).fill(`${LINES}\nOne more line about a tree.`);
  await create(page);
  await made(page);
  await expect(icons(page, 0)).toHaveAttribute('aria-label', 'Change the rocket picture');
  await expect(icons(page, 1)).toHaveAttribute('aria-label', 'Change the moon picture');
  expect(sent).toHaveLength(2); // a script by the person is not sent anywhere
});

test('the video waits a few seconds for the pictures, and never for ever', async ({ page }) => {
  await page.clock.install();
  const late = new Promise(() => {});
  const sent = await pretendWriter(page, 'api.deepseek.com', (n) => (n === 1 ? LINES : late));
  await open(page, { path: board('Pixel') });
  await useDeepSeek(page);
  await expect.poll(() => sent.length).toBe(2);
  await expect(page.locator('#say')).toHaveText('Writing your script');
  await page.clock.fastForward(12_000);
  await made(page);
  await expect(page.locator('#scenes li')).toHaveCount(3);
});

test('layout: the dialog fits the screen in each state', async ({ page }) => {
  await pretendWriter(page, 'api.deepseek.com', () => 401);
  await open(page);
  const fits = async (state) => {
    // It grows a little while it opens, so its size counts only once it stands still.
    await dialog(page).evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)));
    const { left, right, width, inner } = await dialog(page).evaluate((el) => {
      const { left, right } = el.getBoundingClientRect();
      return { left, right, width: innerWidth, inner: el.scrollWidth - el.clientWidth };
    });
    expect(left, state).toBeGreaterThanOrEqual(0);
    expect(right, state).toBeLessThanOrEqual(width);
    expect(inner, state).toBeLessThanOrEqual(0);
    await expect(dialog(page).locator('.big:visible'), state).toHaveCount(1); // one way is the easiest
    for (const button of await dialog(page).locator(':is(.mid, .big):visible').all())
      expect((await button.boundingBox()).height, state).toBeGreaterThanOrEqual(44);
  };
  await fits('the start');
  await page.getByText('Use another AI chat').click();
  await fits('by hand');
  await useDeepSeek(page);
  await expect(page.locator('#keysay')).toHaveText(REFUSED);
  await fits('refused');
});

test('a writer can be disconnected, and a key that was never used is cleared when the dialog closes', async ({
  page,
}) => {
  const kept = watch(page);
  const sent = await pretendWriter(page, 'api.deepseek.com', writes);
  await open(page);
  await page.getByText('Use an API key').click();
  await page.getByLabel('Your DeepSeek key').fill(KEY);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  expect(await kept()).not.toContain(KEY);
  await create(page);
  await page.getByLabel('Your DeepSeek key').fill(KEY);
  await press(page, 'Use this key');
  await made(page);
  const before = sent.length;
  await press(page, 'Change the words');
  await expect(page.locator('#connected')).toContainText('DeepSeek writes your scripts.');
  await press(page, 'Disconnect');
  await expect(page.locator('#connected')).toBeHidden();
  await idea(page).fill(IDEA);
  await create(page);
  await expect(dialog(page)).toBeVisible();
  expect(sent).toHaveLength(before);
});

test('an invalid draft cannot break the board on the way back from OpenRouter', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    sessionStorage.setItem('arf-draft', JSON.stringify({ board: {}, look: 'missing', script: 'Hello.' }));
  });
  await page.goto(board());
  await page.waitForFunction(() => window.ready, null, { timeout: 5000 });
  await copies(page, 'Toy'); // the one in the address
  await expect(page.getByRole('button', { name: 'Create video' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a remix keeps the music and one chosen picture when the original line had two', async ({ page, context }) => {
  await pretendWriter(page, 'api.deepseek.com', (n) => (n === 1 ? 'Coffee has a fake key.' : '[["brain"]]'));
  await start(page);
  await choose(page, 'Pixel');
  await page.locator('#music').selectOption('calm');
  await create(page);
  await useDeepSeek(page);
  await made(page);
  await expect(icons(page, 0)).toHaveAttribute('aria-label', 'Change the brain picture');
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      window.copiedLink = text;
    };
  });
  await press(page, 'Copy a link to this reel');
  const friend = await context.newPage();
  await friend.goto(await page.evaluate(() => window.copiedLink));
  await press(friend, 'Make your own');
  await expect(friend.locator('#music')).toHaveValue('calm');
  await useVoice(friend, '');
  await create(friend);
  await made(friend);
  await expect(icons(friend, 0)).toHaveCount(1, { timeout: 2500 });
  await expect(icons(friend, 0)).toHaveAttribute('aria-label', 'Change the brain picture');
});

test('Only this computer keeps writing and picture selection local even with a connected account', async ({ page }) => {
  let available = false;
  const local = [];
  await page.route('**/local/status', (route) =>
    route.fulfill({ json: { voices: [], writer: { state: available ? 'ready' : 'none' } } }),
  );
  await page.route('**/local/write', (route) => {
    local.push(route.request().postDataJSON().text);
    return route.fulfill({ body: JSON.stringify({ text: 'The local story.' }) + '\n' });
  });
  const online = await pretendWriter(page, 'api.deepseek.com', writes);
  await open(page, { path: board('Paper') });
  available = true;
  await useDeepSeek(page);
  await made(page);
  await press(page, 'Change the words');
  const before = online.length;
  await page.getByRole('radio', { name: 'Only this computer' }).check();
  await expect(page.locator('#connected')).toContainText('DeepSeek is connected but idle.');
  await idea(page).fill('A private idea');
  await expect(page.locator('#plan')).toContainText('write the script');
  await create(page);
  await made(page);
  expect(online).toHaveLength(before);
  expect(local).toEqual([expect.stringContaining('A private idea')]);
  await press(page, 'Change the words');
  await expect(idea(page)).toHaveValue('The local story.');
});

for (const when of ['before Create', 'while music is opening']) {
  test(`an opening recording counts as a script when chosen ${when}`, async ({ page }) => {
    await start(page, { path: board('Paper'), text: 'My first line' });
    await page.evaluate(() => {
      const decode = OfflineAudioContext.prototype.decodeAudioData;
      window.release = [];
      OfflineAudioContext.prototype.decodeAudioData = async function (...args) {
        await new Promise((resolve) => window.release.push(resolve));
        return decode.apply(this, args);
      };
    });
    if (when === 'while music is opening') {
      await page.locator('#musicfile').setInputFiles('tests/audio/spoken.wav');
      await page.waitForFunction(() => window.release.length === 1);
      await create(page);
    }
    await page.locator('#ownfile').setInputFiles('public/voices/af_bella.mp3');
    if (when === 'before Create') await create(page);
    else {
      await page.evaluate(() => window.release.shift()());
      await expect(page.locator('#music')).toHaveValue('own');
    }
    await page.waitForFunction(() => window.release.length === 1);
    await page.evaluate(() => window.release.shift()());
    await expect(page.locator('#voicenote')).toContainText('af_bella');
    await expect(dialog(page)).toBeHidden();
    await made(page);
  });
}
