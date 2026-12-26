// The draft comes back after the tab is closed: the words, the music, a swapped
// picture, the captions and the closing credit.
import { expect } from '@playwright/test';
import { board, idea, openOptions, test, useVoice } from './directory.js';

const SCRIPT = 'Coffee has a fake key. It jams the lock.';
const SAVED = 1200; // ms: 500 ms debounce plus the IndexedDB write

async function openEditor(context) {
  const page = await context.newPage();
  await page.goto(board('Paper'));
  await page.waitForFunction(() => window.ready);
  return page;
}

async function make(page) {
  await page.locator('#make').click();
  await expect(page.locator('#save')).toBeVisible();
}

test('the draft comes back after the tab is closed, with the script and the music', async ({ context }) => {
  const page = await openEditor(context);
  await useVoice(page, '');
  await idea(page).fill(SCRIPT);
  await openOptions(page);
  await page.locator('#music').selectOption('calm');
  await page.waitForTimeout(SAVED);
  await page.close();

  const again = await openEditor(context);
  await expect(idea(again)).toHaveValue(SCRIPT);
  await expect(again.locator('#music')).toHaveValue('calm');
  await again.close();
});

test('the draft keeps a swapped picture after the tab is closed', async ({ context }) => {
  const page = await openEditor(context);
  await useVoice(page, '');
  await idea(page).fill(SCRIPT);
  await make(page);

  const first = page.locator('#scenes li').first().locator('.pic').first();
  await first.click();
  const find = page.locator('#scenes li').first().locator('.find');
  await find.getByLabel('Search pictures').fill('rocket');
  const hit = find.locator('.hits button').first();
  await expect(hit).toBeVisible();
  const name = await hit.getAttribute('aria-label');
  await hit.click();
  await expect(page.locator('#scenes li').first().locator('.pic').first()).toHaveAttribute(
    'aria-label',
    `Change the ${name} picture`,
  );
  await page.waitForTimeout(SAVED);
  await page.close();

  const again = await openEditor(context);
  await expect(idea(again)).toHaveValue(SCRIPT);
  await make(again);
  await expect(again.locator('#scenes li').first().locator('.pic').first()).toHaveAttribute(
    'aria-label',
    `Change the ${name} picture`,
  );
  await again.close();
});

test('the draft keeps the captions and the closing credit after the tab is closed', async ({ context }) => {
  const page = await openEditor(context);
  await useVoice(page, '');
  await idea(page).fill(SCRIPT);
  await make(page);
  await page.locator('[data-step="export"]').click();
  await page.locator('#captions').check();
  const styles = page.getByRole('group', { name: 'Ready-made caption styles' });
  await styles.getByRole('button', { name: 'Bold yellow', exact: true }).click();
  await page.locator('#endline').uncheck();
  await page.waitForTimeout(SAVED);
  await page.close();

  const again = await openEditor(context);
  await expect(idea(again)).toHaveValue(SCRIPT);
  await make(again);
  await again.locator('[data-step="export"]').click();
  await expect(again.locator('#captions')).toBeChecked();
  const values = await again
    .locator('#caption-style select')
    .evaluateAll((all) => all.map((el) => el.value));
  expect(values).toEqual(['top', 'large', 'yellow', 'none', 'normal', 'capitals']);
  await expect(again.locator('#endline')).not.toBeChecked();
  await again.close();
});

test('clearing the script clears the draft', async ({ context }) => {
  const page = await openEditor(context);
  await useVoice(page, '');
  await idea(page).fill(SCRIPT);
  await page.waitForTimeout(SAVED);
  await page.close();

  const again = await openEditor(context);
  await expect(idea(again)).toHaveValue(SCRIPT);
  await again.locator('#clear').click();
  await again.waitForTimeout(SAVED);
  await again.close();

  const third = await openEditor(context);
  await expect(idea(third)).toHaveValue('');
  await third.close();
});