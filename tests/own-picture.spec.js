// "Use your own picture": a photo or a logo in the reel, in every look. It never leaves the device.
import fs from 'node:fs';
import { expect, test as plain } from '@playwright/test';
import { createServer } from 'vite';
import { board, choose, idea, outsideOf, test, useVoice, watch } from './directory.js';

const LOOKS = ['toy', 'clay', 'paper', 'cartoon', 'stickman', 'chalk', 'pixel', 'woodcut'];
const svg = (name, inside, size = 'viewBox="0 0 200 100"') => ({
  name,
  mimeType: 'image/svg+xml',
  buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" ${size}>${inside}</svg>`),
});
const LOGO = svg('shop logo.svg', '<rect x="40" y="20" width="120" height="60" fill="#f0f"/>');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const picture = (scope, name) => button(scope, `Change the ${name} picture`);
const scene = (page, n) => page.locator('#scenes li').nth(n);
const note = (page) => page.locator('.own-picture p');

async function make(page, script = 'The dog runs. A cat sleeps.') {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill(script);
  await choose(page, 'Stickman');
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
}
async function pick(page, file) {
  const asked = page.waitForEvent('filechooser');
  await button(page, 'Use your own picture').click();
  await (await asked).setFiles(file);
}
// Whether the reel shows the colour of the logo at the end of a scene.
const shown = (page, at) =>
  page.locator('#seek').evaluate(async (seek, at) => {
    seek.value = String(seek.max * at);
    seek.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 300));
    const { data } = document.querySelector('#reel').getContext('2d').getImageData(0, 0, 1080, 1920);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 230 && data[i + 1] < 30 && data[i + 2] > 230) count++;
    return count > 5000;
  }, at);

test('a logo takes the place of a picture, with undo and redo, and nothing is sent', async ({ page, baseURL }) => {
  const issues = watch(page);
  const outside = outsideOf(page, baseURL);
  await make(page);
  expect(await shown(page, 0.45)).toBe(false);
  await picture(scene(page, 0), 'dog').click();
  await expect(note(page)).toContainText('It stays on this device');
  await pick(page, LOGO);
  await expect(picture(scene(page, 0), 'shop logo.svg')).toBeFocused();
  await expect(picture(scene(page, 0), 'shop logo.svg').locator('canvas')).toBeVisible();
  await expect.poll(() => shown(page, 0.45)).toBe(true);
  await expect.poll(() => shown(page, 0.95), 'the other scene').toBe(false);

  await button(page, 'Undo picture change in scene 1').click();
  await expect(picture(scene(page, 0), 'dog')).toBeVisible();
  await expect.poll(() => shown(page, 0.45)).toBe(false);
  await button(page, 'Redo picture change in scene 1').click();
  await expect(picture(scene(page, 0), 'shop logo.svg')).toBeVisible();
  await expect.poll(() => shown(page, 0.45)).toBe(true);
  expect(outside).toEqual([]);
  expect(issues).toEqual([]);
});

test('it can be used again in another scene, and stays when the words change', async ({ page }) => {
  await make(page);
  await picture(scene(page, 0), 'dog').click();
  await pick(page, LOGO);
  await picture(scene(page, 1), 'cat').click();
  await expect(page.locator('.hits button').first()).toHaveAttribute('title', 'shop logo.svg');
  await button(page, 'shop logo.svg').click();
  await expect(picture(scene(page, 1), 'shop logo.svg')).toBeVisible();
  await button(page, 'Change the words').click();
  await idea(page).fill('The dog runs. A bird sings.');
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
  await expect(picture(scene(page, 0), 'shop logo.svg')).toBeVisible();
  await expect(picture(scene(page, 1), 'shop logo.svg')).toHaveCount(0);
  await expect.poll(() => shown(page, 0.45)).toBe(true);
});

test('a link has our picture instead, and keeps the other changes', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await make(page);
  await picture(scene(page, 0), 'dog').click();
  await pick(page, LOGO);
  await expect(picture(scene(page, 0), 'shop logo.svg')).toBeVisible();
  await picture(scene(page, 1), 'cat').click();
  await page.getByLabel('Search pictures').fill('rocket');
  await button(page, 'rocket').click();
  await expect(picture(scene(page, 1), 'rocket')).toBeVisible();
  await button(page, 'Copy a link to this reel').click();
  await expect(button(page, 'Link copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const other = await context.newPage();
  await other.goto(link);
  await other.waitForFunction(() => window.ready);
  await button(other, 'Make your own').click();
  await button(other, 'Create video').click();
  await expect(picture(scene(other, 0), 'dog')).toBeVisible();
  await expect(picture(scene(other, 1), 'rocket')).toBeVisible();
});

test('a file that is not a picture says so, and the reel keeps the picture it had', async ({ page }) => {
  await make(page);
  await picture(scene(page, 0), 'dog').click();
  for (const file of [
    { name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('These are not pixels.') },
    svg('empty.svg', ''),
    svg('broken.svg', '<rect'),
  ]) {
    await pick(page, file);
    await expect(note(page), file.name).toHaveText('That picture could not be opened. Try a JPG, PNG, WebP or SVG.');
  }
  await pick(page, { name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(25 * 1024 * 1024 + 1) });
  await expect(note(page)).toHaveText('That picture is too big. Please use a smaller one.');
  await expect(picture(scene(page, 0), 'dog')).toBeVisible();
  await pick(page, LOGO); // and a good one still works after that
  await expect(picture(scene(page, 0), 'shop logo.svg')).toBeVisible();
});

test('the cover image can be saved with a logo in it', async ({ page }) => {
  await make(page);
  await picture(scene(page, 0), 'dog').click();
  await pick(page, LOGO);
  await expect.poll(() => shown(page, 0.45)).toBe(true);
  await button(page, 'Export').first().click();
  const saved = page.waitForEvent('download');
  await page.locator('#cover').click();
  const file = await (await saved).path();
  expect(fs.statSync(file).size).toBeGreaterThan(10_000);
  await expect(page.locator('#download-status')).toHaveText('Cover image saved to your downloads.');
  const sheet = page.waitForEvent('download');
  await page.locator('#storyboard').click();
  const html = fs.readFileSync(await (await sheet).path(), 'utf8');
  const visible = await page.evaluate(async (html) => {
    const img = new Image();
    img.src = new DOMParser().parseFromString(html, 'text/html').querySelector('img').src;
    await img.decode();
    const ctx = new OffscreenCanvas(img.naturalWidth, img.naturalHeight).getContext('2d');
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
    for (let i = 0; i < data.length; i += 4) if (data[i] > 220 && data[i + 1] < 40 && data[i + 2] > 220) return true;
    return false;
  }, html);
  expect(visible).toBe(true);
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

  plain('every look shows the picture, and draws the same moment the same way', async ({ page }) => {
    const seen = await page.evaluate(async (looks) => {
      const reel = await import('/src/conductor.js');
      const paper = new OffscreenCanvas(300, 200);
      const pen = paper.getContext('2d');
      pen.fillStyle = '#ff00ff';
      pen.fillRect(0, 0, 300, 200);
      const name = await reel.addOwnPicture(new File([await paper.convertToBlob()], 'pink.png', { type: 'image/png' }));
      const { board } = reel.makeBoard('The dog runs home. A cat sleeps.');
      await reel.setPicture(board, 0, { slot: 0, icon: name });
      await reel.prepare(board, looks);
      const ctx = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
      const frame = (look, i) => {
        const { start, dur } = board.scenes[i];
        reel.drawFrame(ctx, board, look, start + dur * 0.8);
        return new Uint8ClampedArray(ctx.getImageData(0, 0, 1080, 1920).data);
      };
      return looks.map((look) => {
        const first = frame(look, 0);
        frame(look, 1);
        const again = frame(look, 0);
        let pink = 0;
        for (let i = 0; i < first.length; i += 4)
          if (first[i] - first[i + 1] > 60 && first[i + 2] - first[i + 1] > 60) pink++;
        return { look, pink: pink > 10_000, same: first.every((v, i) => v === again[i]) };
      });
    }, LOOKS);
    expect(seen).toEqual(LOOKS.map((look) => ({ look, pink: true, same: true })));
  });

  plain('a photo stands the right way up, and a logo loses its empty edges', async ({ page }) => {
    const sizes = await page.evaluate(async () => {
      const reel = await import('/src/conductor.js');
      const paper = new OffscreenCanvas(400, 200);
      const pen = paper.getContext('2d');
      pen.fillRect(0, 0, 400, 200);
      const jpeg = new Uint8Array(await (await paper.convertToBlob({ type: 'image/jpeg' })).arrayBuffer());
      // What a phone writes when it is held upright: the picture has to be turned a quarter.
      const exif = [0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8, 0, 1];
      const turned = [1, 18, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
      const photo = [jpeg.slice(0, 2), Uint8Array.from([...exif, ...turned]), jpeg.slice(2)];
      const logo = (size) =>
        `<svg xmlns="http://www.w3.org/2000/svg" ${size}><rect x="50" y="50" width="100" height="25"/></svg>`;
      const files = [
        new File(photo, 'phone.jpg', { type: 'image/jpeg' }),
        new File([logo('viewBox="0 0 200 200"')], 'no size.svg', { type: 'image/svg+xml' }),
        new File([logo('width="200" height="200"')], 'size.svg', { type: 'image/svg+xml' }),
      ];
      const answers = [];
      for (const file of files) {
        const { image } = reel.ownPicture(await reel.addOwnPicture(file));
        answers.push([image.width, image.height]);
      }
      return answers;
    });
    expect(sizes[0]).toEqual([200, 400]);
    for (const [width, height] of sizes.slice(1)) {
      expect(width).toBeGreaterThan(700); // sharp, although the file calls itself small
      expect(width / height).toBeCloseTo(4, 1);
    }
  });

  plain('work that comes back from another page loses the picture, but not the words', async ({ page }) => {
    const back = await page.evaluate(async () => {
      const reel = await import('/src/conductor.js');
      const { board } = reel.makeBoard('The dog runs home. A cat sleeps.');
      const icons = (b) => b.scenes.map((s) => s.props.map((p) => p.icon));
      const before = icons(board);
      board.scenes[0].props[0].icon = 'own-7'; // from before the page was loaded again
      const read = reel.readDraft(JSON.parse(JSON.stringify(board)));
      return { before, after: icons(read), lines: read.scenes.map((s) => s.line) };
    });
    expect(back.lines).toEqual(['The dog runs home.', 'A cat sleeps.']);
    expect(back.after).toEqual([back.before[0].slice(1), back.before[1]]);
  });
});
