// What the search at the top offers before anything is typed, and what it tells a screen reader.
import { expect } from '@playwright/test';
import { addressOf, open, test } from './directory.js';

const field = (page) => page.getByRole('combobox', { name: 'Search categories and creators' });
const recent = (page) => page.getByRole('group', { name: 'Recently opened' }).getByRole('option').locator('b');

test('Recently opened has the latest first, whether it is a category or a creator', async ({ page }) => {
  for (const name of ['8bitScience', 'Toy worlds', 'Claymation', 'Paper cutouts', 'Pixel art', 'Clayrified'])
    await open(page, addressOf(name));
  await open(page, '/');
  await field(page).focus();
  await expect(recent(page)).toHaveText(['Clayrified', 'Pixel art', 'Paper cutouts', 'Claymation']);
  // Opening one again moves it to the front.
  await open(page, addressOf('8bitScience'));
  await open(page, '/');
  await field(page).focus();
  await expect(recent(page)).toHaveText(['8bitScience', 'Clayrified', 'Pixel art', 'Paper cutouts']);
});

test('one result is announced as one result', async ({ page }) => {
  await open(page, '/');
  await field(page).fill('Clayrified');
  await expect(page.locator('#heard')).toHaveText('1 result');
  await field(page).fill('clay');
  await expect(page.locator('#heard')).toHaveText(/^([2-9]|\d\d+) results$/);
});
