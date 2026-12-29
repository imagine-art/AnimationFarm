// "Add your logo": a logo in a corner of the whole reel, in the player, the cover and the saved video.
import fs from 'node:fs';
import { expect, test as plain } from '@playwright/test';
import { createServer } from 'vite';
import { board, choose, idea, outsideOf, test, useVoice, watch } from './directory.js';

const svg = (name, inside) => ({
  name,
  mimeType: 'image/svg+xml',
  buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">${inside}</svg>`),
});
const LOGO = svg('my shop.svg', '<rect x="40" y="20" width="120" height="60" fill="#f0f"/>');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const menu = (page, name) => page.getByRole('combobox', { name, exact: true });
const note = (page) => page.locator('#logo-note');

async function openExport(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(board('Paper'));
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('Coffee wakes you up. The cat stays asleep.');
  await choose(page, 'Stickman');
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
  await page.locator('[data-step="export"]').click();
  await page.getByRole('slider', { name: 'Reel position' }).press('PageUp');
  await expect(page.locator('#cover')).toBeEnabled();
}
async function pick(page, file, name = 'Add your logo') {
  const asked = page.waitForEvent('filechooser');
  await button(page, name).click();
  await (await asked).setFiles(file);
}
// The middle of the pink on the reel, or null.
const pink = (page) =>
  page.locator('#reel').evaluate((canvas) => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, 1080, 1920);
    let [count, x, y] = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4)
      if (data[i] > 230 && data[i + 1] < 30 && data[i + 2] > 230) {
        count++;
        x += (i / 4) % 1080;
        y += Math.floor(i / 4 / 1080);
      }
    return count > 1000 ? `${y / count < 960 ? 'top' : 'bottom'} ${x / count < 540 ? 'left' : 'right'}` : null;
  });
const seen = (page) => expect.poll(() => pink(page));

test('a logo shows at once, moves, grows and goes away, and nothing is sent', async ({ page, baseURL }) => {
  const issues = watch(page);
  const outside = outsideOf(page, baseURL);
  await openExport(page);
  const frame = () => page.locator('#reel').evaluate((canvas) => canvas.toDataURL());
  const before = await frame();
  await expect(menu(page, 'Logo position')).toBeHidden();
  await expect(button(page, 'Remove logo')).toBeHidden();
  await pick(page, LOGO);
  await expect(note(page)).toHaveText('my shop.svg stays on this device. A link to your reel leaves it out.');
  await seen(page).toBe('top right');
  for (const [choice, place] of [
    ['Top left', 'top left'],
    ['Bottom left', 'bottom left'],
    ['Bottom right', 'bottom right'],
  ]) {
    await menu(page, 'Logo position').selectOption(choice);
    await seen(page).toBe(place);
  }
  const normal = await frame();
  await menu(page, 'Logo size').selectOption('Large');
  await expect.poll(async () => (await frame()) !== normal).toBe(true);
  await button(page, 'Remove logo').click();
  await expect(button(page, 'Add your logo')).toBeFocused();
  await expect(menu(page, 'Logo position')).toBeHidden();
  await expect.poll(async () => (await frame()) === before, 'the frame is as it was').toBe(true);
  expect(outside).toEqual([]);
  expect(issues).toEqual([]);
});

test('a file that cannot be opened says so, and the logo from before stays', async ({ page }) => {
  await openExport(page);
  await pick(page, LOGO);
  await seen(page).toBe('top right');
  for (const file of [
    { name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('These are not pixels.') },
    svg('empty.svg', ''),
    svg('broken.svg', '<rect'),
  ]) {
    await pick(page, file, 'Change logo');
    await expect(note(page), file.name).toHaveText('That picture could not be opened. Try a JPG, PNG, WebP or SVG.');
  }
  const big = { name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(25 * 1024 * 1024 + 1) };
  await pick(page, big, 'Change logo');
  await expect(note(page)).toHaveText('That picture is too big. Please use a smaller one.');
  expect(await pink(page)).toBe('top right');
  await pick(page, svg('green.svg', '<rect width="200" height="100" fill="#0f0"/>'), 'Change logo');
  await expect(note(page)).toContainText('green.svg');
  await seen(page).toBe(null);
});

test('the cover image has it, and it stays in the next reel and in another look', async ({ page }) => {
  await openExport(page);
  await pick(page, LOGO);
  await seen(page).toBe('top right');
  await expect(page.locator('#cover')).toBeEnabled();
  const reel = await page.locator('#reel').evaluate((canvas) => canvas.toDataURL().split(',')[1]);
  const saved = page.waitForEvent('download');
  await page.locator('#cover').click();
  expect(fs.readFileSync(await (await saved).path()).toString('base64') === reel).toBe(true);
  await page.locator('[data-step="edit"]').click();
  await page.locator('#swap').getByRole('button', { name: 'Cartoons', exact: true }).click();
  await seen(page).toBe('top right');
  await button(page, 'Change the words').click();
  await idea(page).fill('A bird sings. The dog runs home.');
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
  await seen(page).toBe('top right');
});

test('a link leaves it out, and somebody else’s reel never gets it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openExport(page);
  const copyLink = async () => {
    await button(page, 'Copy a link to this reel').click();
    await expect(button(page, 'Link copied')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    await expect(button(page, 'Copy a link to this reel')).toBeVisible();
    return link;
  };
  const without = await copyLink();
  await pick(page, LOGO);
  await seen(page).toBe('top right');
  const link = await copyLink();
  expect(link).toBe(without);
  await page.evaluate((hash) => (location.hash = hash), new URL(link).hash);
  await expect(button(page, 'Make your own')).toBeVisible();
  await page.waitForTimeout(500); // long enough to draw some frames
  expect(await pink(page)).toBe(null);
  await button(page, 'Make your own').click();
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
  await seen(page).toBe('top right');
});

test('a restored draft asks for the logo again', async ({ page }) => {
  await openExport(page);
  await pick(page, LOGO);
  await seen(page).toBe('top right');
  await page.waitForTimeout(700); // the draft is saved half a second after a change
  await page.goto('/editor.html');
  await page.waitForFunction(() => window.ready);
  await expect(page.locator('#draft-note')).toHaveText('Draft restored. Choose your own logo again to include them.');
});

test('layout: the logo controls fit on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openExport(page);
  const long = `${'a very long name for a logo '.repeat(4)}${'x'.repeat(80)}.svg`;
  await pick(page, { ...LOGO, name: long });
  await expect(menu(page, 'Logo size')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  for (const part of [button(page, 'Change logo'), button(page, 'Remove logo'), menu(page, 'Logo position')])
    expect((await part.boundingBox()).height).toBeGreaterThanOrEqual(44);
});

test('every frame of the saved video has the logo in the same place', async ({ page }) => {
  await openExport(page);
  await pick(page, LOGO);
  await menu(page, 'Logo size').selectOption('Large');
  await seen(page).toBe('top right');
  const saving = page.waitForEvent('download', { timeout: 80_000 });
  await button(page, 'Save video').click();
  const file = await saving;
  const type = file.suggestedFilename().endsWith('.webm') ? 'video/webm' : 'video/mp4';
  const bytes = fs.readFileSync(await file.path()).toString('base64');
  const missing = await page.evaluate(
    async ([bytes, type]) => {
      const video = document.createElement('video');
      video.muted = true;
      const data = Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0));
      video.src = URL.createObjectURL(new Blob([data], { type }));
      await new Promise((done, fail) => Object.assign(video, { onloadeddata: done, onerror: fail }));
      const ctx = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
      const missing = [];
      for (const at of [0, 0.02, 0.25, 0.5, 0.52, 0.75, 0.99]) {
        const landed = new Promise((done) => (video.onseeked = done));
        video.currentTime = video.duration * at;
        await landed;
        ctx.drawImage(video, 0, 0, 1080, 1920);
        const [r, g, b] = ctx.getImageData(830, 121, 1, 1).data; // the middle of a logo 260 wide that ends at 960
        if (r < 200 || g > 70 || b < 200) missing.push([at, r, g, b]);
      }
      return missing;
    },
    [bytes, type],
  );
  expect(missing).toEqual([]);
});

// ---------- the drawing, without the page around it ----------
plain.describe('drawing', () => {
  let server;
  plain.beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
    await server.listen();
  });
  plain.afterAll(async () => server?.close());
  plain.beforeEach(({ page }) => page.goto(server.resolvedUrls.local[0] + 'looks-sheet.html'));

  plain('in every look only the pixels round the logo change, also halfway through a transition', async ({ page }) => {
    const rows = await page.evaluate(async () => {
      const { makeBoard, prepare, drawFrame, drawFilm, openLogo } = await import('/src/conductor.js');
      const LOOKS = ['stickman', 'chalk', 'pixel', 'cartoon', 'paper', 'toy', 'clay'];
      const { board } = makeBoard('The dog runs home. A cat sleeps.');
      await prepare(board, LOOKS);
      const paper = new OffscreenCanvas(300, 150);
      paper.getContext('2d').fillRect(0, 0, 300, 150);
      const opened = await openLogo(new File([await paper.convertToBlob()], 'logo.png', { type: 'image/png' }));
      const ctx = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
      const still = new OffscreenCanvas(1080, 1920);
      still.getContext('2d').fillRect(0, 0, 1080, 1920);
      const film = { shots: [{ start: 0 }], frame: () => still };
      const draw = async (look, t, options) => {
        if (look === 'film') await drawFilm(ctx, board, film, t, options);
        else drawFrame(ctx, board, look, t, options);
        return new Uint32Array(ctx.getImageData(0, 0, 1080, 1920).data.buffer.slice(0));
      };
      const rows = [];
      for (const look of [...LOOKS, 'film'])
        for (const position of ['top-left', 'bottom-right'])
          for (const t of [0, board.scenes[1].start + 0.15, board.duration - 0.1]) {
            const logo = { ...opened, position, size: 'large' };
            const plain = await draw(look, t, { endLine: true });
            const first = await draw(look, t, { endLine: true, logo });
            await draw(look, 1, { logo: { ...logo, size: 'small' } });
            const again = await draw(look, t, { endLine: true, logo });
            const box = { left: 1080, right: 0, top: 1920, bottom: 0 };
            first.forEach((pixel, i) => {
              if (pixel === plain[i]) return;
              const [x, y] = [i % 1080, Math.floor(i / 1080)];
              box.left = Math.min(box.left, x);
              box.right = Math.max(box.right, x);
              box.top = Math.min(box.top, y);
              box.bottom = Math.max(box.bottom, y);
            });
            rows.push({ look, position, box, same: first.every((pixel, i) => pixel === again[i]) });
          }
      return rows;
    });
    expect(rows).toHaveLength(48);
    for (const { look, position, box, same } of rows) {
      const name = `${look}, ${position}`;
      expect(same, name).toBe(true);
      const [left, top] = position === 'top-left' ? [60, 56] : [700, 1620];
      expect(box.left, name).toBeGreaterThanOrEqual(left - 12);
      expect(box.right, name).toBeLessThan(left + 260 + 12);
      expect(box.top, name).toBeGreaterThanOrEqual(top - 12);
      expect(box.bottom, name).toBeLessThan(top + 130 + 12);
      expect(box.right - box.left, name).toBeGreaterThan(200);
    }
  });

  plain('a black and a white logo can be read on their own colour, and a hole stays a hole', async ({ page }) => {
    const seen = await page.evaluate(async () => {
      const { openLogo } = await import('/src/conductor.js');
      const { drawLogo } = await import('/src/modules/draw/index.js');
      const answers = [];
      for (const colour of ['#000000', '#ffffff']) {
        const paper = new OffscreenCanvas(400, 400);
        const pen = paper.getContext('2d');
        pen.strokeStyle = colour;
        pen.lineWidth = 60;
        pen.strokeRect(80, 80, 240, 240); // a frame with nothing inside it
        const opened = await openLogo(new File([await paper.convertToBlob()], 'ring.png', { type: 'image/png' }));
        const ctx = new OffscreenCanvas(1080, 1920).getContext('2d');
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, 1080, 1920);
        drawLogo(ctx, { ...opened, position: 'top-left', size: 'large' });
        const at = (x, y) => ctx.getImageData(x, y, 1, 1).data[0];
        answers.push({ colour, logo: at(65, 121), edge: at(57, 121), middle: at(125, 121), far: at(300, 121) });
      }
      return answers;
    });
    const [black, white] = seen;
    expect(black.logo).toBeLessThan(10);
    expect(white.logo).toBeGreaterThan(245);
    expect(black.edge).toBeGreaterThan(100);
    expect(white.edge).toBeLessThan(155);
    expect([black.middle, black.far]).toEqual([0, 0]);
    expect([white.middle, white.far]).toEqual([255, 255]);
  });

  plain('a half see-through logo is as see-through on the reel as in its file', async ({ page }) => {
    const seen = await page.evaluate(async () => {
      const { openLogo } = await import('/src/conductor.js');
      const { drawLogo } = await import('/src/modules/draw/index.js');
      const paper = new OffscreenCanvas(390, 130);
      const pen = paper.getContext('2d');
      pen.fillStyle = 'rgba(255,0,0,.5)';
      pen.fillRect(0, 0, 390, 130);
      const opened = await openLogo(new File([await paper.convertToBlob()], 'red.png', { type: 'image/png' }));
      return ['#ffffff', '#000000', '#0000ff'].map((colour) => {
        const ctx = new OffscreenCanvas(1080, 1920).getContext('2d');
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, 1080, 1920);
        drawLogo(ctx, { ...opened, position: 'top-left', size: 'large' });
        return [...ctx.getImageData(255, 121, 1, 1).data.slice(0, 3)];
      });
    });
    const expected = [
      [255, 127, 127],
      [128, 0, 0],
      [128, 0, 127],
    ];
    seen.forEach((colour, i) =>
      colour.forEach((value, c) => expect(Math.abs(value - expected[i][c]), `${seen[i]}`).toBeLessThanOrEqual(5)),
    );
  });

  plain('a turned photo, a see-through logo and other formats all open', async ({ page }) => {
    const seen = await page.evaluate(async () => {
      const { openLogo, ownPicture } = await import('/src/conductor.js');
      const paper = new OffscreenCanvas(400, 200);
      const pen = paper.getContext('2d');
      pen.fillStyle = 'rgba(255,0,0,.5)';
      pen.fillRect(100, 50, 200, 100);
      const answers = {};
      for (const type of ['image/png', 'image/webp']) {
        const { image } = await openLogo(new File([await paper.convertToBlob({ type })], 'logo', { type }));
        const alpha = image.getContext('2d').getImageData(image.width >> 1, image.height >> 1, 1, 1).data[3];
        answers[type] = [image.width, image.height, Math.abs(alpha - 128) <= 2];
      }
      const gif = Uint8Array.from(atob('R0lGODlhAQABAIAAAP8AAP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw=='), (c) =>
        c.charCodeAt(0),
      );
      const { image } = await openLogo(new File([gif], 'dot.gif', { type: 'image/gif' }));
      answers.gif = [image.width, image.height];
      const jpeg = new Uint8Array(await (await paper.convertToBlob({ type: 'image/jpeg' })).arrayBuffer());
      const exif = [0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8, 0, 1];
      const turned = [1, 18, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
      const parts = [jpeg.slice(0, 2), Uint8Array.from([...exif, ...turned]), jpeg.slice(2)];
      const photo = (await openLogo(new File(parts, 'phone.jpg', { type: 'image/jpeg' }))).image;
      answers.photo = [photo.width, photo.height];
      answers.inScenes = ownPicture('own-1') !== undefined; // a logo is not one of the pictures for scenes
      return answers;
    });
    expect(seen).toEqual({
      'image/png': [200, 100, true],
      'image/webp': [200, 100, true],
      gif: [1, 1],
      photo: [200, 400],
      inScenes: false,
    });
  });
});
