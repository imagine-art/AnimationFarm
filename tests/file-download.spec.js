// The Download button beside a file of a style always gives the file that is shown.
import { expect } from '@playwright/test';
import { addressOf, open, test } from './directory.js';

const download = (page) => page.locator('#download');
// The first file in the first folder of the tree. It comes out of the ZIP.
async function openFromFolder(page) {
  const folder = page.locator('#folders details').first();
  await folder.locator('summary').first().click();
  const file = folder.locator('button[title]').first();
  await file.click();
  return (await file.getAttribute('title')).split('/').pop();
}

test('a file that did not load has no Download button, and a retry brings it back', async ({ page }) => {
  await page.route('**/*.zip', (route) => route.abort());
  await open(page, addressOf('Toy worlds'));
  await expect(download(page)).toHaveAttribute('download', /\.md$/);
  const name = await openFromFolder(page);
  await expect(page.locator('#text')).toHaveText("This file didn't load. Select it again to retry.");
  await expect(download(page)).toBeHidden();

  await page.unroute('**/*.zip');
  await page.locator('#folders button[aria-current]').click();
  await expect(download(page)).toBeVisible();
  await expect(download(page)).toHaveAttribute('download', name);
});

test('while a file loads, Download does not offer the one before it', async ({ page }) => {
  let release;
  const held = new Promise((done) => (release = done));
  await page.route('**/*.zip', async (route) => {
    await held;
    await route.continue();
  });
  await open(page, addressOf('Toy worlds'));
  const name = await openFromFolder(page);
  await expect(download(page)).toBeHidden();
  release();
  await expect(download(page)).toHaveAttribute('download', name);
  await expect(download(page)).toBeVisible();
  // A guide has an address from the start.
  await page.getByRole('tab').first().click();
  await expect(download(page)).toBeVisible();
  await expect(download(page)).toHaveAttribute('download', /\.md$/);
});

test('switching guides hides the old download until the new guide loads successfully', async ({ page }) => {
  await open(page, addressOf('Toy worlds'));
  await expect(download(page)).toHaveAttribute('download', /README\.md$/);
  const recipe = page.getByRole('tab', { name: 'RECIPE.md' });
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route('**/RECIPE.md', async (route) => {
    await held;
    await route.abort();
  });
  await recipe.click();
  await expect(download(page)).toBeHidden();
  await expect(page.locator('#copy')).toBeHidden();
  await expect(page.locator('#text')).toBeEmpty();
  release();
  await expect(page.locator('#text')).toContainText("This file didn't load");
  await expect(download(page)).toBeHidden();
  await expect(page.locator('#copy')).toBeHidden();
  await page.unroute('**/RECIPE.md');
  await recipe.click();
  await expect(download(page)).toHaveAttribute('download', /RECIPE\.md$/);
  await expect(download(page)).toBeVisible();
  await expect(page.locator('#copy')).toBeVisible();
});

test('a late clipboard result belongs only to the guide that was copied', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText(text) {
          window.copied = text;
          return new Promise((done) => (window.finishCopy = done));
        },
      },
    });
  });
  await open(page, addressOf('Toy worlds'));
  const copy = page.locator('#copy');
  await copy.click();
  await page.getByRole('tab', { name: 'RECIPE.md' }).click();
  await expect(copy).toBeVisible();
  await page.evaluate(() => window.finishCopy());
  await expect(copy).toHaveText('Copy');
  await copy.click();
  expect(await page.evaluate(() => window.copied)).toBe(await page.locator('#text').textContent());
  await page.evaluate(() => window.finishCopy());
  await expect(copy).toHaveText('Copied');
});
