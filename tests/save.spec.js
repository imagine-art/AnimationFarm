// Saving: the order of the formats, what happens when it fails, the screen that stays on, a hidden tab, and Share.
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { board, choose, copies, idea, test, useVoice } from './directory.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const say = (page) => page.locator('#say');
async function make(page) {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('Coffee has a fake key.');
  await choose(page, 'Stickman');
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
}
async function save(page) {
  const download = page.waitForEvent('download');
  await button(page, 'Save video').click();
  const file = await download;
  return { name: file.suggestedFilename(), bytes: fs.readFileSync(await file.path()) };
}
// Takes encoders away, as in a browser that does not have them. The names are the starts of codec names.
const without = (page, ...codecs) =>
  page.addInitScript((gone) => {
    for (const kind of [VideoEncoder, AudioEncoder]) {
      const real = kind.isConfigSupported.bind(kind);
      kind.isConfigSupported = async (config) =>
        gone.some((name) => config.codec.startsWith(name)) ? { supported: false, config } : real(config);
    }
  }, codecs);

test('layout: Woodcut is available in the category picker and fits the preview', async ({ page }) => {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await choose(page, 'Woodcut');
  await useVoice(page, '');
  await idea(page).fill('The dog ran home. The moon is up.');
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
  expect(await page.locator('#reel').evaluate((canvas) => canvas.getBoundingClientRect().right <= innerWidth)).toBe(
    true,
  );
});

test('a Woodcut reel exports and keeps its look in a shared link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await choose(page, 'Woodcut');
  await useVoice(page, '');
  await idea(page).fill('The dog ran home.');
  await button(page, 'Create video').click();
  const { bytes } = await save(page);
  expect(bytes.length).toBeGreaterThan(1024);
  await button(page, 'Copy a link to this reel').click();
  await expect(button(page, 'Link copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const shared = await context.newPage();
  await shared.goto(link);
  await button(shared, 'Make your own').click();
  await copies(shared, 'Woodcut');
});

test('without H.264 it saves a WebM file and says so', async ({ page }) => {
  await without(page, 'avc');
  await make(page);
  const { name, bytes } = await save(page);
  expect(name).toBe('animationfarm-coffee-has-a-fake.webm');
  expect(bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
  await expect(say(page)).toHaveText('Saved to your downloads as a WebM file.');
  const seen = await page.evaluate(async (data) => {
    const file = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'video/webm' });
    const video = document.createElement('video');
    video.src = URL.createObjectURL(file);
    await new Promise((done, failed) => ((video.onloadedmetadata = done), (video.onerror = failed)));
    const sound = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await file.arrayBuffer());
    return { width: video.videoWidth, height: video.videoHeight, video: video.duration, sound: sound.duration };
  }, bytes.toString('base64'));
  expect([seen.width, seen.height]).toEqual([1080, 1920]);
  expect(Math.abs(seen.video - seen.sound)).toBeLessThan(0.1);
});

for (const [name, codecs] of [
  ['with no video encoder', ['avc', 'vp09']],
  ['with no sound encoder for the WebM', ['avc', 'opus']],
])
  test(`${name}, the page says which browsers can save`, async ({ page }) => {
    await without(page, ...codecs);
    await make(page);
    await button(page, 'Save video').click();
    await expect(say(page)).toHaveText('This browser cannot save video. Open this page in Chrome, Edge or Safari 26.');
    await expect(button(page, 'Save video')).toBeEnabled();
  });

test('a late sound notification leaves the save result on screen', async ({ page }) => {
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor(...args) {
        super(...args);
        window.audioForTest = this;
      }
    };
  });
  await without(page, 'avc', 'vp09');
  await make(page);
  await button(page, 'Save video').click();
  const message = 'This browser cannot save video. Open this page in Chrome, Edge or Safari 26.';
  await expect(say(page)).toHaveText(message);
  await page.evaluate(async () => {
    await window.audioForTest.resume();
    window.audioForTest.dispatchEvent(new Event('statechange'));
  });
  expect(await say(page).textContent()).toBe(message);
});

test('when saving fails partway, the page says so, and the next try works', async ({ page }) => {
  await page.addInitScript(() => {
    const { encode } = VideoEncoder.prototype;
    let frames = 0;
    VideoEncoder.prototype.encode = function (...args) {
      if (++frames === 20) throw new DOMException('Codec reclaimed', 'QuotaExceededError');
      return encode.apply(this, args);
    };
  });
  await make(page);
  await button(page, 'Save video').click();
  await expect(say(page)).toHaveText('The video did not finish. Close other tabs and press Save video again.');
  await expect(button(page, 'Save video')).toBeEnabled();
  await expect(button(page, 'Save video')).toBeFocused();
  for (const part of ['#swap', '#scenes', '#extras']) await expect(page.locator(part)).not.toHaveAttribute('inert');
  const { name } = await save(page);
  expect(name).toBe('animationfarm-coffee-has-a-fake.mp4');
  await expect(say(page)).toHaveText('Saved to your downloads.');
});

test('a hidden tab keeps saving, and the screen stays on while the tab is open', async ({ page }) => {
  await page.addInitScript(() => {
    window.locks = { asked: 0, open: 0 };
    const give = async () => {
      window.locks.asked++;
      window.locks.open++;
      let mine = 1;
      const lock = { release: async () => ((window.locks.open -= mine), (mine = 0)) };
      window.lastLock = lock;
      return lock;
    };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: give } });
    window.hide = (hidden) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' });
      if (hidden) window.lastLock.release(); // as the browser does
      document.dispatchEvent(new Event('visibilitychange'));
    };
    // A hidden tab gets no animation frames.
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) => (document.visibilityState === 'hidden' ? 0 : real(run));
  });
  await make(page);
  const locks = () => page.evaluate(() => window.locks);
  expect(await locks()).toEqual({ asked: 0, open: 0 });
  const download = page.waitForEvent('download');
  await button(page, 'Save video').click();
  await expect.poll(locks).toEqual({ asked: 1, open: 1 });
  await page.evaluate(() => window.hide(true));
  expect(await locks()).toEqual({ asked: 1, open: 0 });
  await page.evaluate(() => window.hide(false));
  await expect.poll(locks).toEqual({ asked: 2, open: 1 });
  await page.evaluate(() => window.hide(true));
  await download;
  await expect(say(page)).toHaveText('Saved to your downloads.');
  await page.evaluate(() => window.hide(false));
  expect(await locks()).toEqual({ asked: 2, open: 0 });
});

test('leaving the reel while it is being saved lets the screen go to sleep again', async ({ page }) => {
  await page.addInitScript(() => {
    window.awake = 0;
    const request = async () => (window.awake++, { release: async () => window.awake-- });
    Object.defineProperty(navigator, 'wakeLock', { value: { request } });
  });
  await make(page);
  await button(page, 'Save video').click();
  await expect.poll(() => page.evaluate(() => window.awake)).toBe(1);
  await button(page, 'Change the words').click();
  await expect.poll(() => page.evaluate(() => window.awake)).toBe(0);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('Share offers the saved video, and closing the share sheet is no error', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => {
      navigator.canShare = ({ files }) => files[0].type.startsWith('video/');
      navigator.share = async ({ files }) => {
        window.shared = { name: files[0].name, type: files[0].type, size: files[0].size };
        throw new DOMException('closed', 'AbortError');
      };
    });
    await make(page);
    await expect(button(page, 'Share')).toBeHidden();
    const { bytes } = await save(page);
    await button(page, 'Share').click();
    expect(await page.evaluate(() => window.shared)).toEqual({
      name: 'animationfarm-coffee-has-a-fake.mp4',
      type: 'video/mp4',
      size: bytes.length,
    });
    await expect(say(page)).toHaveText('Saved to your downloads.');
    expect(errors).toEqual([]);
  });
});
