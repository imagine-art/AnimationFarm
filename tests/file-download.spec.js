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
