// "Use your video": the person's own clip plays in one scene in place of the drawing, in every look. It never leaves the device.
import fs from 'node:fs';
import { expect, test as plain } from '@playwright/test';
import { createServer } from 'vite';
import { board, choose, idea, outsideOf, test, useVoice, watch } from './directory.js';

const LOOKS = ['toy', 'clay', 'paper', 'cartoon', 'stickman', 'chalk', 'pixel'];
const file = (name, mimeType) => ({ name, mimeType, buffer: fs.readFileSync(new URL(`./${name}`, import.meta.url)) });
const CLIP = file('clip.mp4', 'video/mp4'); // colour bars side by side, with yellow and blue among them, for 3 seconds
const LONG = file('long-clip.webm', 'video/webm'); // 5 and a half minutes of black
const button = (page, name) => page.getByRole('button', { name, exact: true });
const scene = (page, n) => page.locator('#scenes li').nth(n);
const note = (page) => page.locator('.clip-note');

async function make(page, script = 'The dog runs. A cat sleeps.') {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill(script);
  await choose(page, 'Stickman');
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
}
async function pick(page, n, chosen, label = `Use your own video in scene ${n}`) {
  const asked = page.waitForEvent('filechooser');
  await button(page, label).click();
  await (await asked).setFiles(chosen);
}
// The pages send a small copy of a picture. Whether it shows the yellow and the blue bar of the clip.
function bars(data, share = 1 / 20) {
  let [yellow, blue] = [0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (r > 200 && g > 200 && b < 60) yellow++;
    if (r < 60 && g < 60 && b > 200) blue++;
  }
  return Math.min(yellow, blue) > (data.length / 4) * share;
}
// Whether the reel shows the clip at a share of its length.
const shown = async (page, at) =>
  bars(
    await page.locator('#seek').evaluate(async (seek, at) => {
      seek.value = String(seek.max * at);
      seek.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((done) => setTimeout(done, 300));
      const small = new OffscreenCanvas(108, 192).getContext('2d');
      small.drawImage(document.querySelector('#reel'), 0, 0, 108, 192);
      return [...small.getImageData(0, 0, 108, 192).data];
    }, at),
  );

test('a video plays in place of a scene, with undo and redo, and nothing is sent', async ({ page, baseURL }) => {
  const issues = watch(page);
  const outside = outsideOf(page, baseURL);
  await make(page);
  expect(await shown(page, 0.45)).toBe(false);
  await pick(page, 1, CLIP);
  await expect(button(page, 'Change your video in scene 1')).toBeFocused();
  await expect(button(page, 'Change your video in scene 1').locator('canvas')).toBeVisible();
  await expect(scene(page, 0).locator('.pic')).toHaveCount(1); // the drawing's pictures are not in this scene now
  await expect(note(page)).toContainText('without its sound');
  await expect.poll(() => shown(page, 0.45)).toBe(true);
  await expect.poll(() => shown(page, 0.95), 'the other scene').toBe(false);

  await button(page, 'Undo video change in scene 1').click();
  await expect(button(page, 'Change the dog picture')).toBeVisible();
  await expect.poll(() => shown(page, 0.45)).toBe(false);
  await button(page, 'Redo video change in scene 1').click();
  await expect(button(page, 'Change your video in scene 1')).toBeVisible();
  await expect.poll(() => shown(page, 0.45)).toBe(true);
  await button(page, 'Remove your video from scene 1').click();
  await expect(button(page, 'Use your own video in scene 1')).toBeVisible();
  await expect.poll(() => shown(page, 0.45)).toBe(false);
  expect(outside).toEqual([]);
  expect(issues).toEqual([]);
});

test('the video stays when other words change, and the saved video and the storyboard show it', async ({ page }) => {
  await make(page);
  await pick(page, 1, CLIP);
  await expect(button(page, 'Change your video in scene 1')).toBeVisible();
  await button(page, 'Change the words').click();
  await idea(page).fill('The dog runs. A bird sings.');
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
  await expect(button(page, 'Change your video in scene 1')).toBeVisible();
  await expect.poll(() => shown(page, 0.45)).toBe(true);

  const saving = page.waitForEvent('download');
  await button(page, 'Save video').click();
  const video = fs.readFileSync(await (await saving).path());
  const frames = await page.evaluate(
    async (bytes) => {
      const player = document.createElement('video');
      player.muted = true;
      player.src = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: 'video/mp4' }));
      await new Promise((done, fail) => ((player.onloadeddata = done), (player.onerror = fail)));
      const at = async (share) => {
        player.currentTime = player.duration * share;
        await new Promise((done) => (player.onseeked = done));
        const small = new OffscreenCanvas(108, 192).getContext('2d');
        small.drawImage(player, 0, 0, 108, 192);
        return [...small.getImageData(0, 0, 108, 192).data];
      };
      return [await at(0.3), await at(0.9)];
    },
    [...video],
  );
  expect(frames.map((data) => bars(data))).toEqual([true, false]);

  await button(page, 'Export').first().click();
  const sheet = page.waitForEvent('download');
  await page.locator('#storyboard').click();
  const html = fs.readFileSync(await (await sheet).path(), 'utf8');
  const pictures = await page.evaluate(async (html) => {
    const images = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img');
    const copies = [];
    for (const { src } of images) {
      const img = new Image();
      img.src = src;
      await img.decode();
      const small = new OffscreenCanvas(108, 192).getContext('2d');
      small.drawImage(img, 0, 0, 108, 192);
      copies.push([...small.getImageData(0, 0, 108, 192).data]);
    }
    return copies;
  }, html);
  expect(pictures.some((data) => bars(data))).toBe(true);
});

test('a draft leaves the video out and says so', async ({ context }) => {
  const page = await context.newPage();
  await make(page);
  await pick(page, 1, CLIP);
  await expect(button(page, 'Change your video in scene 1')).toBeVisible();
  const draft = () =>
    page.evaluate(
      () =>
        new Promise((done) => {
          const opening = indexedDB.open('animationfarm-drafts', 1);
          opening.onsuccess = () => {
            const read = opening.result.transaction('drafts').objectStore('drafts').get('active');
            read.onsuccess = () => done(read.result?.draft);
          };
        }),
    );
  await expect.poll(async () => (await draft())?.videos).toBe(true);
  expect(JSON.stringify(await draft())).not.toMatch(/clip\.mp4|clip-\d|blob:/);
  await page.close();
  const again = await context.newPage();
  await again.goto(board('Stickman'));
  await again.waitForFunction(() => window.ready);
  await expect(again.locator('#draft-note')).toHaveText(
    'Draft restored. Choose your own videos again to include them.',
  );
  await button(again, 'Create video').click();
  await expect(button(again, 'Use your own video in scene 1')).toBeVisible();
});

test('a file that is not a video, or is too long, says so, and the scene keeps its drawing', async ({ page }) => {
  await make(page);
  for (const chosen of [
    { name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('These are not frames.') },
    { name: 'empty.webm', mimeType: 'video/webm', buffer: Buffer.alloc(0) },
  ]) {
    await pick(page, 1, chosen);
    await expect(note(page), chosen.name).toHaveText(
      'That video could not be played in this browser. Try an MP4 or a WebM.',
    );
  }
  await pick(page, 1, LONG);
  await expect(note(page)).toHaveText('That video is longer than 5 minutes. Please use a shorter one.');
  await expect(button(page, 'Change the dog picture')).toBeVisible();
  await pick(page, 1, CLIP); // and a good one still works after that
  await expect(button(page, 'Change your video in scene 1')).toBeVisible();
});

// ---------- drawing, without the page around it ----------
plain.describe('drawing', () => {
  let server;
  plain.beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
    await server.listen();
  });
  plain.afterAll(async () => server?.close());
  plain.beforeEach(({ page }) => page.goto(server.resolvedUrls.local[0] + 'looks-sheet.html'));

  plain(
    'every look plays the video, leaves it with a transition, and draws a moment the same way',
    async ({ page }) => {
      const seen = await page.evaluate(async (looks) => {
        const reel = await import('/src/conductor.js');
        const blob = await (await fetch('/tests/clip.mp4')).blob();
        const name = await reel.addOwnClip(new File([blob], 'bars.mp4', { type: 'video/mp4' }));
        const { board } = reel.makeBoard('The dog runs home. A cat sleeps.');
        await reel.setPicture(board, 0, { slot: 0, clip: name });
        await reel.prepare(board, looks);
        const ctx = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
        const small = new OffscreenCanvas(108, 192).getContext('2d', { willReadFrequently: true });
        const frame = async (look, t) => {
          await reel.drawReel(ctx, board, look, t);
          small.drawImage(ctx.canvas, 0, 0, 108, 192);
          return {
            all: new Uint8ClampedArray(ctx.getImageData(0, 0, 1080, 1920).data),
            small: [...small.getImageData(0, 0, 108, 192).data],
          };
        };
        const { start, dur } = board.scenes[0];
        const next = board.scenes[1].start;
        const answers = [];
        for (const look of looks) {
          await frame(look, start + dur * 0.8); // a look's caption font loads the first time it is used
          await document.fonts.ready;
          const first = await frame(look, start + dur * 0.8);
          const after = await frame(look, next + 2);
          const leaving = await frame(look, next + 0.05); // the clip's last frame, on its way out
          const again = await frame(look, start + dur * 0.8);
          const same = (a, b) => a.all.every((v, i) => v === b.all[i]);
          answers.push({
            look,
            first: first.small,
            after: after.small,
            leaving: !same(first, leaving) && !same(after, leaving),
            same: same(first, again),
          });
        }
        return answers;
      }, LOOKS);
      expect(
        seen.map(({ look, first, after, leaving, same }) => ({
          look,
          first: bars(first),
          after: bars(after),
          leaving,
          same,
        })),
      ).toEqual(LOOKS.map((look) => ({ look, first: true, after: false, leaving: true, same: true })));
    },
  );

  plain('a draft or a link from another page never holds the video', async ({ page }) => {
    const back = await page.evaluate(async () => {
      const reel = await import('/src/conductor.js');
      const blob = await (await fetch('/tests/clip.mp4')).blob();
      const name = await reel.addOwnClip(new File([blob], 'bars.mp4', { type: 'video/mp4' }));
      const { board } = reel.makeBoard('The dog runs home. A cat sleeps.');
      await reel.setPicture(board, 0, { slot: 0, clip: name });
      const read = reel.readDraft(JSON.parse(JSON.stringify(board)));
      return {
        had: board.scenes[0].clip,
        after: read.scenes.map((s) => s.clip ?? null),
        uploads: reel.hasUploads(board),
      };
    });
    expect(back).toEqual({ had: 'clip-1', after: [null, null], uploads: false });
  });
});
