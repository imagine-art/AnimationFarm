// "Short clip": a part of the reel as a GIF, read back by the browser.
import fs from 'node:fs';
import { expect, test as plain } from '@playwright/test';
import { createServer } from 'vite';
import { timeLines } from '../src/modules/timing/index.js';
import { board, choose, idea, outsideOf, test, useVoice, watch } from './directory.js';

const status = (page) => page.locator('#download-status');
const slide = (page, t) =>
  page.locator('#seek').evaluate((seek, t) => {
    seek.value = String(t);
    seek.dispatchEvent(new Event('input', { bubbles: true }));
  }, t);

async function openExport(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(board('Paper'));
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('The cat sleeps all day long. The dog runs home.');
  await choose(page, 'Stickman');
  await page.getByRole('button', { name: 'Create video', exact: true }).click();
  await expect(page.locator('#save')).toBeVisible();
  await page.locator('[data-step="export"]').click();
  await expect(page.locator('#gif')).toBeEnabled();
}
async function save(page) {
  const saving = page.waitForEvent('download');
  await page.locator('#gif').click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe('animationfarm-the-cat-sleeps-all.gif');
  return fs.readFileSync(await file.path());
}
// What the browser itself makes of the file. Compares the first frame with the reel as it is on the page.
const look = (page, bytes) =>
  page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const decoder = new ImageDecoder({ data, type: 'image/gif' });
    await Promise.all([decoder.completed, decoder.tracks.ready]);
    const { frameCount, repetitionCount } = decoder.tracks.selectedTrack;
    let length = 0;
    let first;
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
      const { image } = await decoder.decode({ frameIndex });
      length += image.duration;
      first ??= image;
    }
    const pixels = (source) => {
      const ctx = new OffscreenCanvas(360, 640).getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, 360, 640);
      return ctx.getImageData(0, 0, 360, 640).data;
    };
    const [a, b] = [pixels(first), pixels(document.querySelector('#reel'))];
    let off = 0;
    for (let i = 0; i < a.length; i++) off += Math.abs(a[i] - b[i]);
    const { displayWidth: width, displayHeight: height } = first;
    return { width, height, seconds: length / 1e6, forever: repetitionCount === Infinity, off: off / a.length };
  }, bytes.toString('base64'));

test('the GIF starts at the slider, lasts as long as chosen and repeats, and nothing is sent', async ({
  page,
  baseURL,
}) => {
  const issues = watch(page);
  const outside = outsideOf(page, baseURL);
  await openExport(page);
  await slide(page, 1.2);
  await expect(page.locator('#cover')).toBeEnabled();
  const seen = await look(page, await save(page));
  expect(seen).toMatchObject({ width: 360, height: 640, forever: true });
  expect(seen.seconds).toBeCloseTo(3, 6);
  expect(seen.off).toBeLessThan(2);
  await expect(status(page)).toHaveText(/^GIF saved to your downloads\. It is \d+\.\d MB\.$/);
  await expect(page.locator('#seek')).toHaveValue('1.2'); // the paused preview keeps its place
  expect(outside).toEqual([]);
  expect(issues).toEqual([]);
});

test('the whole scene is as long as the scene, also from its middle', async ({ page }) => {
  await openExport(page);
  await page.getByLabel('GIF length').selectOption('The whole scene');
  await slide(page, 1.2);
  const { seconds } = await look(page, await save(page));
  const { scenes } = timeLines({ lines: ['The cat sleeps all day long.', 'The dog runs home.'] });
  expect(Math.abs(seconds - scenes[0].dur)).toBeLessThan(0.006); // a GIF counts in hundredths
});

test('a change to the reel stops a GIF that is being made', async ({ page }) => {
  await openExport(page);
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.getByLabel('GIF length').selectOption('10 seconds');
  await page.locator('#gif').click();
  await expect(status(page)).toHaveText(/^Preparing the GIF/);
  await page.locator('#captions').uncheck();
  await expect(status(page)).toBeEmpty();
  await page.waitForTimeout(1500);
  expect(downloads).toBe(0);
  await page.getByLabel('GIF length').selectOption('3 seconds');
  expect((await save(page)).toString('latin1', 0, 6)).toBe('GIF89a'); // and the next one works
});

test('layout: the GIF length fits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openExport(page);
  const menu = page.getByLabel('GIF length');
  await expect(menu).toBeVisible();
  expect((await menu.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

plain.describe('without the page around it', () => {
  let server;
  plain.beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
    await server.listen();
  });
  plain.afterAll(async () => server?.close());

  plain('AI video reads its own copy of the clips, keeps the captions and closes the copy', async ({ page }) => {
    await page.goto(server.resolvedUrls.local[0] + 'looks-sheet.html');
    const seen = await page.evaluate(async () => {
      const { makeBoard, saveGif } = await import('/src/conductor.js');
      const { board } = makeBoard('The dog runs home. A cat sleeps.');
      const still = new OffscreenCanvas(1080, 1920);
      const pen = still.getContext('2d');
      let closed = 0;
      const film = {
        shots: [{ start: 0 }, { start: board.scenes[1].start }],
        frame: () => {
          throw new Error('The preview lost its place');
        },
        fork: async () => ({
          frame: async (at) => {
            pen.fillStyle = at ? '#00f' : '#f00';
            pen.fillRect(0, 0, 1080, 1920);
            return still;
          },
          close: () => closed++,
        }),
      };
      const file = async (captions) =>
        new Uint8Array(
          await (await saveGif({ board, look: 'film', film, at: 0, seconds: board.duration, captions })).arrayBuffer(),
        );
      const [bare, words] = [await file(false), await file(true)];
      const decoder = new ImageDecoder({ data: bare, type: 'image/gif' });
      await Promise.all([decoder.completed, decoder.tracks.ready]);
      const colours = [];
      for (let frameIndex = 0; frameIndex < decoder.tracks.selectedTrack.frameCount; frameIndex++) {
        const { image } = await decoder.decode({ frameIndex });
        const ctx = new OffscreenCanvas(360, 640).getContext('2d');
        ctx.drawImage(image, 0, 0);
        colours.push([...ctx.getImageData(180, 320, 1, 1).data].join());
      }
      const failing = {
        ...film,
        fork: async () => ({ frame: () => Promise.reject(new Error('gone')), close: () => closed++ }),
      };
      const error = await saveGif({ board, look: 'film', film: failing, at: 0, seconds: 3 }).catch((e) => e.message);
      return { colours, more: words.length > bare.length, closed, error };
    });
    expect(seen).toEqual({ colours: ['255,0,0,255', '0,0,255,255'], more: true, closed: 3, error: 'gone' });
  });
});
