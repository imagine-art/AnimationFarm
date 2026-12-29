// "Open a file" under the script box, with real files and with a file that is dropped on it.
import path from 'node:path';
import { expect } from '@playwright/test';
import { board, idea, open, outsideOf, test, watch } from './directory.js';

const PURR = path.resolve(import.meta.dirname, 'documents/purr.docx');
const text = (name, words, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.from(words) });
const picker = (page) => page.locator('#scriptfile');
const note = (page) => page.locator('#script-note');
const back = (page) => page.getByRole('button', { name: 'Bring back my words' });

test('every browser: a Word document fills the box, stays on the device and becomes a video', async ({
  page,
  baseURL,
}) => {
  const issues = watch(page);
  const outside = outsideOf(page, baseURL);
  await open(page, board('Paper'));
  const asked = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a file', exact: true }).click();
  await (await asked).setFiles(PURR);
  await expect(idea(page)).toHaveValue(/^Why cats purr\n\nCats purr when they are happy & calm\./);
  await expect(idea(page)).toHaveValue(/猫はなぜ鳴く。$/);
  await expect(note(page)).toHaveText('These are the words of purr.docx.');
  await expect(back(page)).toHaveCount(0); // there was nothing before
  await expect(page.locator('#count')).toHaveText(/^\d+ words, about \d+ seconds$/);
  expect(outside).toEqual([]);

  await page.locator('#options').evaluate((options) => (options.open = true));
  await page.locator('#voice').selectOption('');
  await page.getByRole('button', { name: 'Create video', exact: true }).click();
  await expect(page.locator('#save')).toBeVisible();
  await page.locator('[data-step="edit"]').click();
  await expect(page.locator('#scenes .line').first()).toHaveText('Why cats purr');
  expect(issues).toEqual([]);
});

test('the words from before come back, and typing ends the offer', async ({ page }) => {
  await open(page, board('Paper'));
  await idea(page).fill('My own words. They matter.');
  await picker(page).setInputFiles(text('talk.srt', '1\n00:00:00,000 --> 00:00:02,000\nThe dog\nran home.\n'));
  await expect(idea(page)).toHaveValue('The dog ran home.');
  await back(page).click();
  await expect(idea(page)).toHaveValue('My own words. They matter.');
  await expect(idea(page)).toBeFocused();
  await expect(note(page)).toBeHidden();

  await picker(page).setInputFiles(text('talk.txt', 'From a file. It works.'));
  await expect(back(page)).toBeVisible();
  await idea(page).press('End');
  await idea(page).pressSequentially(' More.');
  await expect(note(page)).toBeHidden();
  await expect(idea(page)).toHaveValue(/More\./);
});

test('a file that cannot be used changes nothing and says why', async ({ page }) => {
  await open(page, board('Paper'));
  await idea(page).fill('My own words. They matter.');
  for (const [file, words] of [
    [text('a.pdf', '%PDF-1.7'), /^That kind of file does not work here\./],
    [text('b.docx', 'PK\u0003\u0004 damaged'), /^That file could not be opened\./],
    [text('c.txt', '  \n'), 'There are no words in that file.'],
  ]) {
    await picker(page).setInputFiles(file);
    await expect(note(page)).toHaveText(words);
    await expect(idea(page)).toHaveValue('My own words. They matter.');
  }
});

test('a name with markup in it is only text, and a long script says that it was cut', async ({ page }) => {
  await open(page, board('Paper'));
  await picker(page).setInputFiles(text('<img src=x onerror=alert(1)>.txt', 'The dog runs home. '.repeat(6000)));
  await expect(note(page)).toHaveText('Only the start of <img src=x onerror=alert(1)>.txt fits here.');
  await expect(note(page).locator('img')).toHaveCount(0);
  await expect(page.locator('#count')).toHaveText(/The reel will stop at 3 minutes\.$/);
});

test('words that are typed while a file opens are not lost, and the last of two files wins', async ({ page }) => {
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      if (this.name.startsWith('slow')) await new Promise((done) => (window.letGo = done));
      return read.call(this);
    };
  });
  await open(page, board('Paper'));
  await picker(page).setInputFiles(text('slow.txt', 'Too late.'));
  await expect(note(page)).toHaveText('Opening your script');
  await idea(page).fill('Typed in the meantime.');
  await page.evaluate(() => window.letGo());
  await expect(note(page)).toBeHidden();
  await page.waitForTimeout(200);
  await expect(idea(page)).toHaveValue('Typed in the meantime.');

  await picker(page).setInputFiles(text('slow.txt', 'Too late.'));
  await picker(page).setInputFiles(text('fast.txt', 'The last one.'));
  await expect(idea(page)).toHaveValue('The last one.');
  await page.evaluate(() => window.letGo());
  await page.waitForTimeout(200);
  await expect(idea(page)).toHaveValue('The last one.');
});

test('a file can be dropped on the box, and dragged words are left to the browser', async ({ page }) => {
  await open(page, board('Paper'));
  const drag = (type, files) =>
    idea(page).evaluate(
      (box, { type, files }) => {
        const dataTransfer = new DataTransfer();
        if (files) dataTransfer.items.add(new File(['Dropped here. It works.'], 'drop.txt', { type: 'text/plain' }));
        else dataTransfer.setData('text/plain', 'only words');
        const event = new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true });
        box.dispatchEvent(event);
        return [event.defaultPrevented, document.querySelector('#ask').classList.contains('dropping')];
      },
      { type, files },
    );
  expect(await drag('dragenter', true)).toEqual([false, true]);
  expect(await drag('dragleave', true)).toEqual([false, false]);
  await drag('dragenter', true);
  expect(await drag('dragover', true)).toEqual([true, true]);
  expect(await drag('drop', true)).toEqual([true, false]);
  await expect(idea(page)).toHaveValue('Dropped here. It works.');
  for (const type of ['dragenter', 'dragover', 'drop']) expect(await drag(type, false)).toEqual([false, false]);
});

test('layout: the button and the note fit', async ({ page }) => {
  await open(page, board('Paper'));
  await picker(page).setInputFiles(text(`${'a-very-long-name-'.repeat(12)}.txt`, 'One. Two.'));
  await expect(note(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open a file', exact: true })).toBeVisible();
  await expect(page.locator('#clear')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
