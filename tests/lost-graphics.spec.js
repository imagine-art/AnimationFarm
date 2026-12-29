// The browser can take the graphics away (a driver restart, little memory, a backgrounded tab). A reel must not
// be saved frozen without a word, and the preview must come back by itself. See issue #83.
import { expect } from '@playwright/test';
import { board, idea, test, useVoice } from './directory.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const say = (page) => page.locator('#say');

// Keeps every WebGL context the page makes, so a test can take the graphics away and give them back.
const hook = (page) =>
  page.addInitScript(() => {
    window.gls = [];
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      const ctx = real.call(this, kind, ...rest);
      if (/webgl/.test(kind) && ctx && !window.gls.includes(ctx)) window.gls.push(ctx);
      return ctx;
    };
    window.loseGraphics = () =>
      (window.exts = window.gls.map((g) => g.getExtension('WEBGL_lose_context'))).forEach((e) => e?.loseContext());
    window.restoreGraphics = () =>
      window.exts.forEach((e) => {
        try {
          e.restoreContext();
        } catch {}
      });
  });

async function makeToy(page) {
  await page.goto(board('Toy')); // a 3D look
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('Here is a key. The dog ran home.');
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible({ timeout: 60_000 });
}

test('a 3D reel is not saved frozen when the graphics are lost: the save stops and says so', async ({ page }) => {
  await hook(page);
  await makeToy(page);
  await page.evaluate(() => window.loseGraphics());
  await button(page, 'Save video').click();
  // Before this fix the save would finish and report success with a frozen picture. Now it stops with a message.
  await expect(say(page)).toHaveText(
    'The graphics stopped while saving, so the video was not finished. Press Save video to try again.',
    { timeout: 60_000 },
  );
  await expect(button(page, 'Save video')).toBeEnabled();
  // The preview test covers coming back once the graphics return.
});

test('the preview keeps drawing after the graphics are lost and come back', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await hook(page);
  await makeToy(page);
  const pixels = () =>
    page.evaluate(() => {
      const c = document.querySelector('#reel');
      const g = Object.assign(document.createElement('canvas'), { width: 60, height: 100 }).getContext('2d');
      g.drawImage(c, 0, 0, 60, 100);
      return [...g.getImageData(0, 0, 60, 100).data];
    });
  await page.locator('#seek').evaluate((s) => ((s.value = String(+s.max - 0.1)), s.dispatchEvent(new Event('input'))));
  await page.waitForTimeout(400);
  const before = await pixels();
  await page.evaluate(() => window.loseGraphics());
  await page.waitForTimeout(300);
  await page.evaluate(() => window.restoreGraphics());
  await page.waitForTimeout(1200);
  await page.locator('#seek').evaluate((s) => ((s.value = '0.1'), s.dispatchEvent(new Event('input'))));
  await page.waitForTimeout(500);
  const after = await pixels();
  const variety = new Set(after.filter((_, i) => i % 4 === 0)).size;
  expect(variety, 'the recovered frame is not one flat colour').toBeGreaterThan(5);
  expect(after, 'the preview moved on from the earlier frame').not.toEqual(before);
  expect(errors).toEqual([]);
});
