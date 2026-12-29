import { expect } from '@playwright/test';
import { board, choose, idea, test, useVoice } from './directory.js';

test('open an exported project in a fresh browser without starting a render', async ({ page, browser }) => {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('The dog runs. A cat sleeps.');
  await choose(page, 'Stickman');
  await page.locator('#make').click();
  await page.locator('body[data-state="done"] [data-step="export"]').press('Enter');
  const downloading = page.waitForEvent('download');
  await page.locator('#save-project').click();
  const file = await downloading;
  const other = await browser.newPage();
  try {
    await other.goto(new URL(board(), page.url()).href);
    await other.waitForFunction(() => window.ready);
    await other.locator('#project-file').setInputFiles(await file.path());
    await expect(other.locator('#project-note')).toContainText('Project opened');
    await expect(idea(other)).toHaveValue('The dog runs. A cat sleeps.');
    await expect(other.locator('body')).toHaveAttribute('data-state', 'write');
  } finally {
    await other.close();
  }
});
