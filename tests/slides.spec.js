// The window that saves a reel as picture slides.
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { board, choose, test, useVoice, watch } from './directory.js';

const LINES = ['The cat sleeps all day long.', 'The dog runs home.', 'A small bird sings.'];
const button = (page, name) => page.getByRole('button', { name, exact: true });
const say = (page) => page.locator('#slides-say');

async function openSlides(page, lines = LINES, look = 'Stickman') {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await choose(page, look);
  await useVoice(page, '');
  await page.locator('#script').fill(lines.join('\n\n'));
  await button(page, 'Create video').click();
  await page.locator('body[data-state="done"] #steps [data-step="export"]').press('Enter');
  await page.locator('#slides').click();
  await expect(page.getByRole('dialog', { name: 'Save as picture slides' })).toBeVisible();
}
const ready = (page, count) =>
  expect(say(page)).toHaveText(`${count} ${count === 1 ? 'slide' : 'slides'}, ready to save.`);
const sizes = (page) =>
  page.locator('#slides-list img').evaluateAll(async (imgs) => {
    await Promise.all(imgs.map((img) => img.decode()));
    return imgs.map((img) => [img.naturalWidth, img.naturalHeight]);
  });
// The bytes of a slide on the screen
const bytes = (page, i) =>
  page
    .locator('#slides-list img')
    .nth(i)
    .evaluate(async (img) =>
      btoa(String.fromCharCode(...new Uint8Array(await (await fetch(img.src)).arrayBuffer()).slice(0, 1e5))),
    );
async function save(page, name) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, name).click()]);
  return { name: file.suggestedFilename(), data: fs.readFileSync(await file.path()) };
}

test('every browser: a reel is saved as a ZIP of pictures and as a PDF', async ({ page }) => {
  await openSlides(page);
  await ready(page, 3);
  expect(await sizes(page)).toEqual(Array(3).fill([1080, 1350]));

  const zip = await save(page, 'Save pictures');
  expect(zip.name).toBe('animationfarm-the-cat-sleeps-all-slides.zip');
  await expect(say(page)).toHaveText('Saved to your downloads. The ZIP has 3 pictures in it.');
  for (const i of [1, 2, 3]) expect(zip.data.includes(`animationfarm-the-cat-sleeps-all-slides-0${i}.jpg`)).toBe(true);
  // What is saved is what was on the screen.
  const shown = Buffer.from(await bytes(page, 1), 'base64').subarray(0, 40_000);
  expect(zip.data.includes(shown)).toBe(true);

  const pdf = await save(page, 'Save as PDF');
  expect(pdf.name).toBe('animationfarm-the-cat-sleeps-all-slides.pdf');
  expect(pdf.data.toString('latin1')).toMatch(/^%PDF-1\.4[\s\S]*\/Count 3 [\s\S]*%%EOF\n$/);
  expect(pdf.data.includes(shown)).toBe(true);
});

test('the shape, the words, the numbers and the chosen scenes change the slides', async ({ page }) => {
  const issues = watch(page);
  await openSlides(page);
  await ready(page, 3);
  let before = await bytes(page, 0);
  for (const name of ['Number the slides', 'Write the words on the slides']) {
    await page.getByLabel(name).uncheck();
    await ready(page, 3);
    const now = await bytes(page, 0);
    expect(now, name).not.toBe(before);
    before = now;
  }
  await page.getByLabel('Full screen, 9:16').check();
  await ready(page, 3);
  expect(await sizes(page)).toEqual(Array(3).fill([1080, 1920]));

  await page.getByLabel(`Slide for “${LINES[1]}”`).uncheck();
  await ready(page, 2);
  expect((await save(page, 'Save as PDF')).data.toString('latin1')).toContain('/Count 2 ');
  for (const line of [LINES[0], LINES[2]]) await page.getByLabel(`Slide for “${line}”`).uncheck();
  await expect(say(page)).toHaveText('Choose at least one slide.');
  await expect(button(page, 'Save pictures')).toBeDisabled();
  await expect(button(page, 'Save as PDF')).toBeDisabled();
  expect(issues).toEqual([]);
});

test('the closing credit is on the last slide unless it is switched off', async ({ page }) => {
  await openSlides(page);
  await ready(page, 3);
  const [first, last] = [await bytes(page, 0), await bytes(page, 2)];
  await button(page, 'Close').click();
  await page.locator('#endline').uncheck();
  await page.locator('#slides').click();
  await ready(page, 3);
  expect(await bytes(page, 0)).toBe(first);
  expect(await bytes(page, 2)).not.toBe(last);
});

test('a long reel says how many pictures a post can have', async ({ page }) => {
  await openSlides(
    page,
    Array.from({ length: 22 }, (_, i) => `Cat number ${i + 1} sleeps.`),
  );
  await expect(say(page)).toHaveText('22 slides. Instagram takes up to 20 in one post. Click a slide to leave it out.');
  await expect(button(page, 'Save pictures')).toBeEnabled();
});

test('closing the window early leaves the reel as it was', async ({ page }) => {
  const issues = watch(page);
  await openSlides(page);
  await button(page, 'Close').click();
  await expect(page.locator('#slides-list li')).toHaveCount(0);
  await expect(page.locator('#playback')).toHaveAccessibleName('Play preview');
  await page.locator('#playback').click();
  await expect(page.locator('#playback')).toHaveAccessibleName('Pause preview');
  expect(issues).toEqual([]);
});

test('a phone hands the pictures to another app', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async ({ files }) => (window.shared = files.map(({ name, type }) => `${name} ${type}`));
  });
  await openSlides(page);
  await ready(page, 3);
  await button(page, 'Share the pictures').click();
  expect(await page.evaluate(() => window.shared)).toEqual(
    [1, 2, 3].map((i) => `animationfarm-the-cat-sleeps-all-slides-0${i}.jpg image/jpeg`),
  );
  await context.close();
});

test('layout: the window with the slides fits every screen', async ({ page }) => {
  await openSlides(page);
  await ready(page, 3);
  await expect(button(page, 'Share the pictures')).toBeHidden();
  for (const [width, height] of [
    [320, 700],
    [390, 844],
    [1280, 860],
  ]) {
    await page.setViewportSize({ width, height });
    const dialog = page.locator('#slides-dialog');
    expect(await dialog.evaluate((box) => box.scrollWidth <= box.clientWidth), `${width}`).toBe(true);
    for (const name of ['Save pictures', 'Save as PDF']) {
      await button(page, name).scrollIntoViewIfNeeded();
      const box = await button(page, name).boundingBox();
      expect(box.height, `${name} at ${width}`).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, `${name} at ${width}`).toBeLessThanOrEqual(width);
    }
  }
});
