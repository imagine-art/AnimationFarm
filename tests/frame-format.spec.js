import { expect } from '@playwright/test';
import { board, idea, test, useVoice } from './directory.js';
import fs from 'node:fs';

test('the preview, PNG and encoded reel agree on dimensions', async ({ page }) => {
  await page.goto(board('Stickman'));
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('A cat sleeps.');
  await page.locator('#make').click();
  await page.locator('body[data-state="done"] #steps [data-step="export"]').press('Enter');
  for (const [shape, w, h] of [
    ['square', 1080, 1080],
    ['landscape', 1920, 1080],
    ['portrait', 1080, 1920],
  ]) {
    await page.locator('#frame-format').selectOption(shape);
    await expect(page.locator('#cover')).toBeEnabled();
    expect(await page.locator('#reel').evaluate((c) => [c.width, c.height])).toEqual([w, h]);
    const downloading = page.waitForEvent('download');
    await page.locator('#cover').click();
    const png = fs.readFileSync(await (await downloading).path());
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([w, h]);
    if (shape !== 'landscape') continue;
    const saving = page.waitForEvent('download');
    await page.locator('#save').click();
    const bytes = fs.readFileSync(await (await saving).path());
    const size = await page.evaluate(async (data) => {
      const video = document.createElement('video');
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve;
        video.onerror = reject;
      });
      return [video.videoWidth, video.videoHeight];
    }, bytes.toString('base64'));
    expect(size).toEqual([w, h]);
  }
});
