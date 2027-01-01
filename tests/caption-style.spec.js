// The caption menus and the ready-made styles: in the player, in the cover, in the saved video and in a link.
import fs from 'node:fs';
import { expect, test as plain } from '@playwright/test';
import { createServer } from 'vite';
import { board, choose, idea, test, useVoice, watch } from './directory.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const menu = (page, name) => page.getByRole('combobox', { name, exact: true });
const frame = (page) => page.locator('#reel').evaluate((canvas) => canvas.toDataURL());
const values = (page) => page.locator('#caption-style select').evaluateAll((all) => all.map((el) => el.value));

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

test('each menu changes the paused frame at once, and turning captions off hides the menus', async ({ page }) => {
  const issues = watch(page);
  await openExport(page);
  const seen = [await frame(page)];
  for (const [name, choice] of [
    ['Position', 'Bottom'],
    ['Size', 'Large'],
    ['Spoken word', 'Blue'],
    ['Background', 'Dark box'],
    ['Word effect', 'Highlight'],
    ['Letters', 'ALL CAPS'],
  ]) {
    await menu(page, name).selectOption(choice);
    await expect(page.locator('#cover')).toBeEnabled();
    seen.push(await frame(page));
  }
  expect(new Set(seen).size).toBe(7);
  await page.locator('#captions').uncheck();
  await expect(menu(page, 'Position')).toBeHidden();
  await page.locator('#captions').check();
  await expect(page.locator('#cover')).toBeEnabled();
  expect(await frame(page)).toBe(seen.at(-1)); // the choices are still there
  const downloading = page.waitForEvent('download');
  await page.locator('#cover').click();
  const cover = fs.readFileSync(await (await downloading).path());
  expect(cover.toString('base64') === seen.at(-1).split(',')[1]).toBe(true);
  expect(issues).toEqual([]);
});

test('one press on a ready-made style sets every menu, and a menu makes it your own again', async ({ page }) => {
  await openExport(page);
  const styles = page.getByRole('group', { name: 'Ready-made caption styles' });
  const pressed = styles.locator('[aria-pressed="true"]');
  await expect(pressed).toHaveText('Match the style');
  const first = await frame(page);
  const seen = [first];
  for (const name of ['Bold yellow', 'Clean box', 'Big pop', 'Highlight', 'One word']) {
    await styles.getByRole('button', { name, exact: true }).click();
    await expect(pressed).toHaveText(name);
    await expect(page.locator('#cover')).toBeEnabled();
    seen.push(await frame(page));
  }
  expect(new Set(seen).size).toBe(6);
  expect(await values(page)).toEqual(['top', 'large', 'style', 'none', 'single', 'capitals']);
  await menu(page, 'Size').selectOption('Small');
  await expect(pressed).toHaveCount(0);
  await styles.getByRole('button', { name: 'Match the style', exact: true }).click();
  await expect(page.locator('#cover')).toBeEnabled();
  expect(await frame(page)).toBe(first);
});

test('layout: a phone gets one row of styles, and the menus open on request', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openExport(page);
  const styles = page.getByRole('group', { name: 'Ready-made caption styles' });
  const more = button(page, 'Customize');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(menu(page, 'Size')).toBeHidden();
  const tops = await styles.locator('button').evaluateAll((all) => all.map((el) => el.offsetTop));
  expect(new Set(tops).size).toBe(1);
  await button(page, 'One word').click(); // the last one, which the row has to bring into view
  await expect(button(page, 'One word')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  // With the keyboard, each style comes into view as a whole.
  const cut = () =>
    page.evaluate(() => {
      const { left, right } = document.activeElement.getBoundingClientRect();
      return left < 16 || right > 374;
    });
  for (const name of ['Highlight', 'Big pop', 'Clean box', 'Bold yellow', 'Match the style']) {
    await page.keyboard.press('Shift+Tab');
    await expect(button(page, name)).toBeFocused();
    expect(await cut(), name).toBe(false);
  }
  await more.press('Enter');
  await expect(menu(page, 'Size')).toHaveValue('large');
  await more.click();
  await expect(menu(page, 'Size')).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(menu(page, 'Size')).toBeVisible();
  await expect(more).toBeHidden();
});

test('a link shows the same captions, and one without choices follows the look', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openExport(page);
  const copyLink = async () => {
    await button(page, 'Copy a link to this reel').click();
    await expect(button(page, 'Link copied')).toBeVisible();
    return page.evaluate(() => navigator.clipboard.readText());
  };
  const before = await copyLink();
  await menu(page, 'Position').selectOption('Bottom');
  await menu(page, 'Background').selectOption('Light box');
  await menu(page, 'Letters').selectOption('ALL CAPS');
  await expect(button(page, 'Copy a link to this reel')).toBeVisible();
  const after = await copyLink();
  for (const [link, expected] of [
    [after, ['bottom', 'normal', 'style', 'light', 'normal', 'capitals']],
    [before, ['top', 'normal', 'style', 'none', 'normal', 'normal']],
  ]) {
    const friend = await context.newPage();
    await friend.goto(link);
    await expect(button(friend, 'Make your own')).toBeVisible();
    expect(await values(friend)).toEqual(expected);
    await friend.close();
  }
});

test('a link keeps the closing line switched off', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openExport(page);
  for (const on of [false, true]) {
    await page.locator('#endline').setChecked(on);
    await button(page, 'Copy a link to this reel').click();
    await expect(button(page, 'Link copied')).toBeVisible();
    const friend = await context.newPage();
    await friend.goto(await page.evaluate(() => navigator.clipboard.readText()));
    await expect(button(friend, 'Make your own')).toBeVisible();
    await expect(friend.locator('#endline')).toBeChecked({ checked: on });
    await friend.close();
    await expect(button(page, 'Copy a link to this reel')).toBeVisible();
  }
});

// ---------- the drawing, without the page around it ----------
plain.describe('drawing', () => {
  let server;
  plain.beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
    await server.listen();
  });
  plain.afterAll(async () => server?.close());

  plain('captions stay in their part of the frame in every look, clear of the closing credit', async ({ page }) => {
    await page.goto(server.resolvedUrls.local[0] + 'looks-sheet.html');
    const rows = await page.evaluate(async () => {
      const { makeBoard, prepare, drawFrame, drawFilm } = await import('/src/conductor.js');
      const LOOKS = ['stickman', 'chalk', 'pixel', 'cartoon', 'paper', 'woodcut', 'toy', 'clay'];
      const { board } = makeBoard('Internationally acknowledged characteristics misunderstanding responsibilities.');
      await Promise.all(
        ['90px "Patrick Hand"', '800 90px Gabarito', '70px Silkscreen'].map((f) => document.fonts.load(f)),
      );
      await prepare(board, LOOKS);
      const ctx = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
      const still = new OffscreenCanvas(1080, 1920);
      still.getContext('2d').fillRect(0, 0, 1080, 1920);
      const film = { shots: [{ start: 0 }], frame: () => still };
      const t = board.duration - 0.6;
      const draw = async (look, options) => {
        ctx.clearRect(0, 0, 1080, 1920);
        if (look === 'film') await drawFilm(ctx, board, film, t, options);
        else drawFrame(ctx, board, look, t, options);
        return new Uint32Array(ctx.getImageData(0, 0, 1080, 1920).data.buffer);
      };
      // The edges of everything that differs between two frames.
      const edges = (a, b) => {
        const box = { left: 1080, right: 0, top: 1920, bottom: 0 };
        for (let i = 0; i < a.length; i++) {
          if (a[i] === b[i]) continue;
          const [x, y] = [i % 1080, Math.floor(i / 1080)];
          box.left = Math.min(box.left, x);
          box.right = Math.max(box.right, x);
          box.top = Math.min(box.top, y);
          box.bottom = Math.max(box.bottom, y);
        }
        return box;
      };
      const out = [];
      for (const look of [...LOOKS, 'film']) {
        const clean = await draw(look, { captions: false });
        for (const [position, effect, background] of [
          ['top', 'grow', 'dark'],
          ['top', 'marker', 'none'],
          ['bottom', 'grow', 'dark'],
          ['bottom', 'marker', 'none'],
          ['bottom', 'single', 'light'],
        ]) {
          const captions = { position, size: 'large', colour: 'pink', background, effect, letters: 'capitals' };
          const words = await draw(look, { captions });
          const words2 = await draw(look, { captions, endLine: true });
          out.push({ look, position, effect, words: edges(clean, words), credit: edges(words, words2) });
        }
      }
      return out;
    });
    expect(rows).toHaveLength(45);
    for (const { look, position, effect, words, credit } of rows) {
      const name = `${look}, ${effect} at the ${position}`;
      expect(words.left, name).toBeGreaterThanOrEqual(60);
      expect(words.right, name).toBeLessThanOrEqual(1020);
      if (position === 'top') {
        expect(words.top, name).toBeGreaterThan(200);
        expect(words.bottom, name).toBeLessThan(600);
        expect(credit.top, name).toBeGreaterThan(words.bottom);
      } else {
        expect(words.top, name).toBeGreaterThan(1430); // the ground that the characters stand on
        expect(words.bottom, name).toBeLessThan(1800);
        expect(credit.bottom, name).toBeLessThan(words.top);
      }
    }
  });

  plain('the saved video gets the captions that were chosen', async ({ page }) => {
    await page.route('**/captions.html', (r) => r.fulfill({ contentType: 'text/html', body: '' }));
    await page.route('**/src/modules/save/index.js*', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body: 'export const saveVideo = ({ drawFrame }) => { window.drawSaved = drawFrame; return { blob: null }; }',
      }),
    );
    await page.goto(server.resolvedUrls.local[0] + 'captions.html');
    const same = await page.evaluate(async () => {
      const { makeBoard, saveReel, drawFrame } = await import('/src/conductor.js');
      const { board } = makeBoard('Coffee wakes you up.');
      const captions = { position: 'bottom', size: 'small', colour: 'green', background: 'light', effect: 'grow' };
      await saveReel({ board, look: 'stickman', mood: 'none', captions });
      const pixels = async (draw) => {
        const ctx = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
        await draw(ctx);
        return new Uint32Array(ctx.getImageData(0, 0, 1080, 1920).data.buffer);
      };
      const saved = await pixels((ctx) => window.drawSaved(ctx, 1));
      const player = await pixels((ctx) => drawFrame(ctx, board, 'stickman', 1, { captions }));
      const usual = await pixels((ctx) => drawFrame(ctx, board, 'stickman', 1));
      return [saved.every((p, i) => p === player[i]), saved.every((p, i) => p === usual[i])];
    });
    expect(same).toEqual([true, false]);
  });
});

test('a change of look and a shared link keep captions switched off', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openExport(page);
  await page.locator('#captions').uncheck();
  await page.locator('[data-step="edit"]').click();
  const paper = page.locator('#swap').getByRole('button', { name: 'Paper cutouts', exact: true });
  await paper.press('ArrowRight');
  await expect(page.locator('#swap').getByRole('button', { name: 'Cartoons', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(paper).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(paper).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-step="export"]').click();
  await expect(page.locator('#captions')).not.toBeChecked();
  await button(page, 'Copy a link to this reel').click();
  await expect(button(page, 'Link copied')).toBeVisible();
  const friend = await context.newPage();
  await friend.goto(await page.evaluate(() => navigator.clipboard.readText()));
  await expect(button(friend, 'Make your own')).toBeVisible();
  await expect(friend.locator('#captions')).not.toBeChecked();
});
