// The full app with the real helper and a pretend Voicebox, plus a static copy with no helper.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { expect } from '@playwright/test';
import { createServer } from '../local/server.mjs';
import { board, choose, idea, test, useVoice } from './directory.js';

const DIST = path.resolve(import.meta.dirname, '../dist'); // built by playwright.config.js before the tests
const LINES = ['Coffee has a fake key.', 'It jams the lock.', 'Then you stay awake.'];
// The fields of the real app: backend/services/voices.py in github.com/jamiepine/voicebox.
const VOICES = [
  { id: '7f3a', object: 'voice', name: 'Zoya', language: 'ur', engine: 'qwen', kind: 'cloned' },
  { id: 'kokoro:af_heart', object: 'voice', name: 'Heart', language: 'en', engine: 'kokoro', kind: 'preset' },
];
const BUILTIN = ['No voice, music only', 'Bella', 'Fenrir', 'Emma, British'];

// A WAV file, 24 kHz and one channel, like the ones from Voicebox.
function tone(seconds) {
  const rate = 24000;
  const frames = rate * seconds;
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + frames * 2, 4);
  wav.write('WAVEfmt ', 8);
  for (const [at, value] of [
    [16, 16],
    [24, rate],
    [28, rate * 2],
    [40, frames * 2],
  ])
    wav.writeUInt32LE(value, at);
  for (const [at, value] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    wav.writeUInt16LE(value, at);
  wav.write('data', 36);
  for (let i = 0; i < frames; i++) wav.writeInt16LE(Math.round(Math.sin(i / 12) * 9000), 44 + i * 2);
  return wav;
}
const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));
function stop(server) {
  server.close();
  server.closeAllConnections();
}

// answer(n) decides what happens to the n-th line: a number, or 'close' for an app that is closed at that moment.
async function openVoicebox({ answer = () => 200, seconds = 1 } = {}) {
  const asked = [];
  const server = http.createServer(async (req, res) => {
    if (req.url === '/v1/audio/voices') return res.end(JSON.stringify({ object: 'list', data: VOICES }));
    let body = '';
    for await (const chunk of req) body += chunk;
    asked.push(JSON.parse(body));
    const status = await answer(asked.length);
    if (status === 'close') return stop(server);
    if (status === 200) return res.end(tone(seconds));
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end('{"error":{"message":"The model for \'tts-1\' is not downloaded yet.","code":"model_not_downloaded"}}');
  });
  return { asked, server, url: `http://127.0.0.1:${await listen(server)}` };
}

const running = [];
test.afterEach(() => running.splice(0).forEach(stop));
// The real writer is a large download, so the tests bring a pretend one.
const NO_WRITER = { status: () => ({ state: 'none', mb: 0 }) };
async function openLocal(page, box, writer = NO_WRITER) {
  const helper = createServer({ folder: DIST, voicebox: box?.url ?? 'http://127.0.0.1:9', writer });
  running.push(helper, ...(box ? [box.server] : []));
  await page.goto(`http://localhost:${await listen(helper)}${board()}`);
  await page.waitForFunction(() => window.ready);
}
async function make(page, voice) {
  await useVoice(page, voice);
  await idea(page).fill(LINES.join(' '));
  await choose(page, 'Paper');
  await page.getByRole('button', { name: 'Create video' }).click();
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const say = (page) => page.locator('#say');

test('Voicebox voices come after the built-in ones, and one of them speaks the whole reel', async ({ page }) => {
  const box = await openVoicebox();
  await openLocal(page, box);
  const menu = page.locator('#voice option');
  await expect(menu).toHaveText([...BUILTIN, 'Heart (Voicebox)', 'Zoya (Voicebox)', 'Use my own audio']);
  await make(page, 'local/kokoro:af_heart');
  await expect.poll(() => box.asked.length).toBe(LINES.length);
  await expect(button(page, 'Save video')).toBeVisible();
  await expect(say(page)).toHaveText('Your reel is ready.');
  expect(box.asked).toEqual(
    LINES.map((input) => ({ model: 'tts-1', voice: 'kokoro:af_heart', input, response_format: 'wav' })),
  );
});

test('the first chance to save already says the voice is missing', async ({ page }) => {
  await page.addInitScript(() => {
    // A long reel can take seconds to mix, before the voice starts.
    const start = OfflineAudioContext.prototype.startRendering;
    const held = new Promise((done) => (window.continueMix = done));
    OfflineAudioContext.prototype.startRendering = async function () {
      await held;
      return start.call(this);
    };
  });
  const box = await openVoicebox();
  await openLocal(page, box);
  await make(page, 'local/kokoro:af_heart');
  await page.locator('#save').waitFor();
  expect(await page.locator('#save').textContent()).toBe('Save without the voice');
  await page.evaluate(() => window.continueMix());
  await expect.poll(() => box.asked.length).toBe(LINES.length);
  await expect(button(page, 'Save video')).toBeVisible();
});

async function waitForVoice(page, seconds = 1) {
  const voice = Promise.withResolvers();
  const box = await openVoicebox({ answer: () => voice.promise, seconds });
  await openLocal(page, box);
  await make(page, 'local/kokoro:af_heart');
  await expect.poll(() => box.asked.length).toBe(1);
  await button(page, 'Pause the reel').click();
  return voice.resolve;
}

test.describe('saving while waiting for Voicebox', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  for (const status of [200, 400]) {
    test(`a paused early save stays paused when Voicebox returns ${status} during export`, async ({ page }) => {
      const finishVoice = await waitForVoice(page);
      await page.evaluate(() => {
        navigator.canShare = () => true;
        // Hold only the next render (the export mix). Release it after the voice has answered.
        const original = OfflineAudioContext.prototype.startRendering;
        OfflineAudioContext.prototype.startRendering = async function () {
          OfflineAudioContext.prototype.startRendering = original;
          await new Promise((done) => (window.finishMix = done));
          return original.call(this);
        };
        const decode = OfflineAudioContext.prototype.decodeAudioData;
        window.decoded = 0;
        OfflineAudioContext.prototype.decodeAudioData = async function (bytes) {
          const result = await decode.call(this, bytes);
          window.decoded++;
          return result;
        };
      });
      const download = page.waitForEvent('download');
      await button(page, 'Save without the voice').click();
      await page.waitForFunction(() => window.finishMix !== undefined);
      const response = page.waitForResponse('**/local/voice');
      finishVoice(status);
      await (await response).finished();
      if (status === 200) await page.waitForFunction((count) => window.decoded >= count, LINES.length);
      await page.evaluate(() => window.finishMix());
      await download;
      await expect(say(page)).toContainText(status === 200 ? 'without narration' : 'The voice did not load');
      await expect(button(page, 'Play the reel')).toBeVisible();
      await expect(button(page, 'Save video')).toBeVisible();
      if (status !== 200) return;
      await expect(page.locator('#share')).toBeHidden();

      // The new one-second recording moves the second cut from 2.4 to 1.6 seconds.
      await page.evaluate(() => {
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
          if (this.context instanceof AudioContext) window.jumpedTo ??= args[1];
          return start.apply(this, args);
        };
      });
      await page.locator('#scenes .line').nth(1).click();
      await expect.poll(() => page.evaluate(() => window.jumpedTo ?? 0)).toBeCloseTo(1.6, 1);
    });
  }
});

test('a paused cover stays in the chosen scene after narration changes the timing', async ({ page }) => {
  const finishVoice = await waitForVoice(page, 6);
  const seek = page.locator('#seek');
  await seek.fill('3.60');
  await expect(page.locator('#scenes li').nth(1)).toHaveClass(/on/);
  await expect(seek).toHaveAttribute('aria-valuetext', /^3\.60 of/);
  await seek.press('ArrowRight');
  await expect(seek).toHaveAttribute('aria-valuetext', /^3\.63 of/);
  finishVoice(200);
  await expect(say(page)).toHaveText('Your reel is ready.');
  await expect.poll(() => seek.evaluate((v) => v.valueAsNumber)).toBeCloseTo(9.76, 1);
  await expect(page.locator('#scenes li').nth(1)).toHaveClass(/on/);
  await expect(button(page, 'Play the reel')).toBeVisible();
});

test('a scene cut by the 3-minute narration limit keeps its picture when narration is removed', async ({ page }) => {
  const finishVoice = await waitForVoice(page, 61);
  const last = page.locator('#scenes li').nth(2);
  await last.locator('.pic').first().click();
  await page.getByLabel('Search pictures').fill('rocket');
  await button(page, 'rocket').click();
  await expect(button(last, 'Change the rocket picture')).toBeVisible();
  await button(last, 'Change the rocket picture').click();
  await expect(page.getByLabel('Search pictures')).toBeFocused();
  finishVoice(200);
  await expect(say(page)).toContainText('3 minutes');
  await expect(page.locator('#scenes li')).toHaveCount(2);
  await expect(page.locator('#scenes .line').last()).toBeFocused();
  await expect(button(page, 'Play the reel')).toBeVisible();
  await button(page, 'Change the words').click();
  await useVoice(page, '');
  await button(page, 'Create video').click();
  await expect(page.locator('#scenes li')).toHaveCount(3);
  await expect(button(last, 'Change the rocket picture')).toBeVisible();
});

test('when Voicebox is closed halfway, the page says so and the reel is still saved', async ({ page }) => {
  const box = await openVoicebox({ answer: (n) => (n === 1 ? 200 : 'close') });
  await openLocal(page, box);
  await make(page, 'local/kokoro:af_heart');
  await expect(say(page)).toHaveText('Voicebox is not open. Open it and try again, or pick another voice.');
  expect(box.asked).toHaveLength(2);
  const download = page.waitForEvent('download');
  await button(page, 'Save video').click();
  const file = await (await download).path();
  expect(fs.readFileSync(file).subarray(4, 8).toString()).toBe('ftyp');
});

test('a voice that Voicebox cannot make is not called a closed Voicebox', async ({ page }) => {
  await openLocal(page, await openVoicebox({ answer: () => 400 }));
  await make(page, 'local/kokoro:af_heart');
  await expect(say(page)).toHaveText('The voice did not load. Your reel still works with music.');
  await expect(button(page, 'Save video')).toBeVisible();
});

test('without Voicebox nothing looks broken', async ({ page }) => {
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await openLocal(page);
  await expect(page.locator('#voice option')).toHaveText([...BUILTIN, 'Use my own audio']);
  await make(page, '');
  await expect(say(page)).toHaveText('Your reel is ready.');
  await expect(page.locator('#voicenote')).toHaveText('');
  expect(problems).toEqual([]);
});

test.describe('with service workers allowed', () => {
  test.use({ serviceWorkers: 'allow' });
  test('the helper gives several cores at once, so the page loads one time and adds nothing', async ({ page }) => {
    const loads = [];
    page.on('load', () => loads.push(page.url()));
    await openLocal(page);
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
    await page.waitForTimeout(1000);
    expect(loads).toHaveLength(1);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  });
});

// The real address, answered from our own build. Nothing goes out to the internet.
test('a static copy of the full app works in a subfolder and never asks for the local helper', async ({
  page,
  context,
}) => {
  const SITE = 'https://example.org/AnimationFarm/';
  const asked = [];
  const missing = [];
  await context.route(/^https?:/, (route) => {
    if (route.request().url().startsWith('https://www.instagram.com/')) return route.fallback();
    const url = route.request().url().split('?')[0];
    asked.push(url);
    const file = path.join(DIST, url.slice(SITE.length) || 'index.html');
    if (url.startsWith(SITE) && fs.existsSync(file)) return route.fulfill({ path: file });
    missing.push(url);
    return route.fulfill({ status: 404 });
  });
  await page.goto(SITE + board().slice(1));
  await page.waitForFunction(() => window.ready);
  await expect(page.locator('#voice option')).toHaveText([...BUILTIN, 'Use my own audio']);
  await make(page, '');
  await expect(button(page, 'Save video')).toBeVisible();
  await page.locator('#swap').getByRole('button', { name: 'Toy worlds' }).click();
  await expect(page.locator('#swap').getByRole('button', { name: 'Toy worlds' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(asked.filter((url) => url.includes('/local/'))).toEqual([]);
  expect(missing).toEqual([]);
  expect(asked.some((url) => url.endsWith('.glb'))).toBe(true);
});

test('this computer alone turns an idea into a video, after it has downloaded its writer once', async ({ page }) => {
  let has = false;
  let arrive;
  const asked = [];
  const writer = {
    status: () => ({ state: has ? 'ready' : 'missing', mb: 3367 }),
    async get({ onProgress }) {
      onProgress(0.42);
      await new Promise((done) => (arrive = done));
      has = true;
    },
    ask: async ({ text }) => (asked.push(text), `1. ${LINES.join('\n2. ')}`),
  };
  await openLocal(page, undefined, writer);
  await choose(page, 'Paper');
  await useVoice(page, '');
  await page.getByRole('radio', { name: 'Only this computer' }).check();
  await expect(page.locator('#plan')).toContainText('The writer is downloaded once, 3.4 GB.');
  await idea(page).fill('Why does coffee wake you up?');
  await button(page, 'Create video').click();
  await expect(say(page)).toContainText('Downloading the free writer to this computer');
  await expect(say(page)).toContainText('42%');
  arrive();
  await expect(button(page, 'Save video')).toBeVisible();
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain('about: Why does coffee wake you up?');
  await page.getByRole('button', { name: 'Change the words' }).click();
  await expect(idea(page)).toHaveValue(LINES.join('\n'));
  await expect(page.locator('#plan')).not.toContainText('downloaded once');
});

test('when the writer on this computer stops, the board says why and keeps the idea', async ({ page }) => {
  const status = () => ({ state: 'ready', mb: 3367 });
  const ask = () => Promise.reject(Object.assign(new Error('x'), { code: 'WRITER_FAILED' }));
  await openLocal(page, undefined, { status, get: async () => {}, ask });
  await choose(page, 'Paper');
  await page.getByRole('radio', { name: 'Only this computer' }).check();
  await idea(page).fill('Why does coffee wake you up?');
  await button(page, 'Create video').click();
  await expect(page.locator('#writersay')).toContainText('Close other big programs and try again.');
  await expect(page.locator('#openrouter')).toBeHidden();
  await expect(page.locator('#withkey')).toBeHidden();
  await expect(page.locator('#byhand')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(idea(page)).toHaveValue('Why does coffee wake you up?');
});

test('a computer that the writer does not run on says so, and a whole script still works', async ({ page }) => {
  await openLocal(page);
  await choose(page, 'Paper');
  await page.getByRole('radio', { name: 'Only this computer' }).check();
  await idea(page).fill('Why does coffee wake you up?');
  await expect(page.locator('#plan')).toContainText('does not run on this kind of computer');
  await idea(page).fill(LINES.join(' '));
  await expect(page.locator('#plan')).toContainText('Free.');
});
