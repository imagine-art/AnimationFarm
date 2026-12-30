import fs from 'node:fs';
import { expect } from '@playwright/test';
import { board, choose, test, useVoice } from './directory.js';

async function openExport(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(board('Paper')); // every browser can draw it
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await page.locator('#script').fill('Coffee wakes you up. The cat stays asleep.');
  await choose(page, 'Stickman');
  await page.locator('#make').click();
  await page.locator('#save').waitFor();
  await page.locator('[data-step="export"]').click();
  await expect(page.locator('#cover')).toBeEnabled();
}
const pixels = (page) => page.locator('#reel').evaluate((canvas) => canvas.toDataURL().split(',')[1]);

test('every browser: scrubbing pauses the reel and the cover matches the chosen frame', async ({ page }) => {
  await openExport(page);
  const mute = page.locator('#mute');
  await expect(mute).toHaveAccessibleName('Mute preview');
  await mute.click();
  await expect(mute).toHaveAccessibleName('Unmute preview');
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
  await mute.click();
  await expect(mute).toHaveAccessibleName('Mute preview');
  await expect(mute).toHaveAttribute('aria-pressed', 'false');
  const slider = page.getByRole('slider', { name: 'Reel position' });
  await slider.press('Home');
  await slider.press('PageUp');
  await expect(page.locator('#playback')).toHaveAccessibleName('Play preview');
  await expect(page.locator('#cover')).toBeEnabled();
  const captioned = await pixels(page);
  await page.locator('#captions').uncheck();
  await expect(page.locator('#cover')).toBeEnabled();
  const clean = await pixels(page);
  expect(clean === captioned).toBe(false);
  const downloading = page.waitForEvent('download');
  await page.locator('#cover').click();
  const cover = await downloading;
  expect(cover.suggestedFilename()).toBe('animationfarm-coffee-wakes-you-up.png');
  const data = fs.readFileSync(await cover.path());
  expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([1080, 1920]);
  expect(data.equals(Buffer.from(clean, 'base64'))).toBe(true);
  // One press of an arrow key is one frame of the video, and Page Up is one second.
  const at = () => slider.evaluate((el) => el.valueAsNumber);
  expect(await at()).toBe(1);
  await slider.press('ArrowRight');
  await slider.press('ArrowRight');
  await slider.press('ArrowRight');
  expect(await at()).toBe(1.1);
  await slider.press('ArrowLeft');
  expect(await at()).toBe(1.07);
  await slider.press('End');
  await expect(page.locator('#cover')).toBeEnabled();
  expect((await pixels(page)) === clean).toBe(false);
  await page.locator('#playback').click();
  await expect(page.locator('#pause')).toHaveAccessibleName('Pause the reel');
});

test('layout: all export controls fit on phones and desktops', async ({ page }) => {
  await openExport(page);
  for (const width of [320, 390, 768, 821, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    const outside = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '#timeline > *, #caption-presets, #export-info :is(button:not(#caption-presets *), select), #captions, #save',
        ),
      ]
        .filter((el) => {
          const { left, right, width } = el.getBoundingClientRect();
          return width && (left < -1 || right > innerWidth + 1);
        })
        .map((el) => el.id),
    );
    expect(outside, 'export at ' + width).toEqual([]);
  }
});
