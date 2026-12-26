// On a phone, the reel stays in view as a small one while the choices of the export step are on screen.
import { expect } from '@playwright/test';
import { board, choose, idea, test, useVoice, watch } from './directory.js';

const place = (page) => page.locator('#pause').boundingBox();
const frame = (page) => page.locator('#reel').evaluate((canvas) => canvas.toDataURL());
const height = (page) => page.evaluate(() => document.documentElement.scrollHeight);

async function make(page, width) {
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(board('Paper'));
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('Coffee wakes you up. The cat stays asleep.');
  await choose(page, 'Stickman');
  await page.locator('#make').click();
  await page.locator('#save').waitFor();
}

test('layout: a phone keeps a small reel in view next to the export choices', async ({ page }) => {
  const issues = watch(page);
  await make(page, 390);
  await page.locator('[data-step="export"]').click();
  await page.evaluate(() => scrollTo(0, 0));
  const before = await place(page);
  const long = await height(page);

  // It comes as soon as the reel is gone, and it never lies on the switch for the closing credit.
  await page.locator('#extras .tick').evaluate((el) => scrollTo(0, el.getBoundingClientRect().top - 90));
  await expect(page.locator('body')).toHaveClass(/reel-away/);
  await page.locator('#endline').click();
  await expect(page.locator('#endline')).not.toBeChecked();

  await page.locator('#export-info').evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await expect(page.locator('body')).toHaveClass(/reel-away/);
  const small = await place(page);
  expect(small.height).toBeLessThan(before.height * 0.65);
  expect(small.width / small.height).toBeCloseTo(9 / 16, 1);
  const bar = await page.locator('#top').boundingBox();
  expect(small.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(small.x + small.width).toBeLessThanOrEqual(390);
  expect(await height(page)).toBe(long); // nothing below it moves

  // It is the same reel: a choice shows in it, and a press plays it.
  await page.locator('#playback').evaluate((el) => el.classList.contains('paused') || el.click());
  await expect(page.locator('#cover')).toBeEnabled();
  const captioned = await frame(page);
  await page.locator('#captions').click();
  await expect(page.locator('#cover')).toBeEnabled();
  expect((await frame(page)) === captioned).toBe(false);
  await expect(page.locator('body')).toHaveClass(/reel-away/);
  await page.locator('#pause').click();
  await expect(page.locator('#pause')).toHaveAccessibleName('Pause the reel');

  const hide = page.getByRole('button', { name: 'Hide small preview' });
  const beforeHide = await height(page);
  await hide.click();
  await expect(hide).toBeHidden();
  await expect(page.locator('#pause')).toHaveCSS('position', 'static');
  expect(await height(page)).toBe(beforeHide);
  await page.evaluate(() => scrollTo(0, 0));
  // Hiding the preview already cleared reel-away. Wait for the full reel to enter
  // the viewport before scrolling it away again so the observer sees both moves.
  await expect(page.locator('.reelwrap')).toBeInViewport();
  await expect(page.locator('body')).not.toHaveClass(/reel-away/);
  expect(await place(page)).toEqual(before);
  await page.locator('#export-info').evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await expect(hide).toBeVisible();
  expect(issues).toEqual([]);
});

test('layout: every export choice can be reached beside the small reel, down to 320 pixels', async ({ page }) => {
  await make(page, 390);
  await page.locator('[data-step="export"]').click();
  for (const [width, tall] of [
    [320, 568],
    [390, 844],
    [820, 1180],
  ]) {
    await page.setViewportSize({ width, height: tall });
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const controls = page.locator('#export-info :is(button, select, input):visible');
    await controls.last().focus();
    for (let i = (await controls.count()) - 1; i >= 0; i--) {
      await expect(controls.nth(i)).toBeFocused();
      const free = await controls.nth(i).evaluate((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      });
      expect(free, `control ${i} at ${width}`).toBe(true);
      await page.keyboard.press('Shift+Tab');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('layout: the reel keeps its place on a wide screen and on the other steps', async ({ page }) => {
  await make(page, 390);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const position = () => page.locator('#pause').evaluate((el) => getComputedStyle(el).position);
  expect(await position()).toBe('static');
  await page.locator('[data-step="export"]').click();
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(position).toBe('fixed');
  await page.setViewportSize({ width: 1280, height: 600 });
  await expect.poll(position).toBe('static');
});
