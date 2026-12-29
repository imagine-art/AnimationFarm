import { expect } from '@playwright/test';
import { board, choose, idea, test, useVoice } from './directory.js';

test('edit scenes with their pictures and keep the script in sync', async ({ page }) => {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('The dog runs. A cat sleeps.');
  await choose(page, 'Stickman');
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  await click('Create video');
  const lines = page.locator('#scenes .line');
  await click('Move up scene 2');
  await expect(lines).toHaveText(['A cat sleeps.', 'The dog runs.']);
  await expect(page.locator('#scenes li').first().getByLabel('Change the cat picture')).toBeVisible();
  await click('Duplicate scene 1');
  await expect(lines).toHaveText(['A cat sleeps.', 'A cat sleeps.', 'The dog runs.']);
  page.on('dialog', (dialog) => dialog.accept());
  await click('Delete scene 3');
  await expect(lines).toHaveText(['A cat sleeps.', 'A cat sleeps.']);
  await click('Change the words');
  await expect(idea(page)).toHaveValue('A cat sleeps.\nA cat sleeps.');
});
