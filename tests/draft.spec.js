// The draft comes back after the tab is closed: the words, the music, a swapped
// picture, the captions and the closing credit.
import { expect } from '@playwright/test';
import { toLink } from '../src/modules/share/index.js';
import { board, copies, idea, openOptions, test, useVoice } from './directory.js';

const SCRIPT = 'Coffee has a fake key. It jams the lock.';

// Wait for the actual committed draft, independently of the tab's own fallback.
const stored = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('animationfarm-drafts', 2);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const read = db.transaction('drafts').objectStore('drafts').get('active');
          read.onsuccess = () => resolve(read.result?.draft);
          read.onerror = () => reject(read.error);
          db.close();
        };
      }),
  );
const saved = (page) => expect.poll(() => stored(page));
const storedMedia = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('animationfarm-drafts', 2);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const read = db.transaction('drafts').objectStore('drafts').get('active');
          read.onsuccess = () => {
            const media = read.result?.media;
            const details = (file) => (file ? { name: file.name, type: file.type, size: file.size } : null);
            resolve({
              pictureUses: media?.pictureUses,
              pictures: media?.pictures?.map(({ name, file }) => ({ name, ...details(file) })),
              voice: details(media?.voice),
              music: { size: media?.music?.byteLength },
              musicName: media?.musicName,
              musicType: media?.musicType,
            });
          };
          read.onerror = () => reject(read.error);
          db.close();
        };
      }),
  );

async function openEditor(context, look = 'Stickman') {
  const page = await context.newPage();
  await page.goto(look ? board(look) : '/editor.html');
  await page.waitForFunction(() => window.ready);
  return page;
}

async function make(page) {
  await page.locator('#make').click();
  await expect(page.locator('#save')).toBeVisible();
}

test('the draft comes back after the tab is closed, with the script and the music', async ({ context }) => {
  const page = await openEditor(context, 'Paper');
  await useVoice(page, '');
  await idea(page).fill(SCRIPT);
  await openOptions(page);
  await page.locator('#music').selectOption('calm');
  await saved(page).toMatchObject({ script: SCRIPT, mood: 'calm', look: 'paper', from: { kind: 'category' } });
  await page.close();

  const again = await openEditor(context, null);
  await copies(again, 'Paper');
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
  await saved(page).toMatchObject({ swaps: [expect.any(Array)] });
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
  await saved(page).toMatchObject({ captions: { colour: 'yellow' }, endLine: false });
  await page.close();

  const again = await openEditor(context);
  await expect(idea(again)).toHaveValue(SCRIPT);
  await make(again);
  await again.locator('[data-step="export"]').click();
  await expect(again.locator('#captions')).toBeChecked();
  const values = await again.locator('#caption-style select').evaluateAll((all) => all.map((el) => el.value));
  expect(values).toEqual(['top', 'large', 'yellow', 'none', 'normal', 'capitals']);
  await expect(again.locator('#endline')).not.toBeChecked();
  await again.close();
});

test('clearing the script clears the draft', async ({ context }) => {
  const page = await openEditor(context);
  await useVoice(page, '');
  await idea(page).fill(SCRIPT);
  await saved(page).toMatchObject({ script: SCRIPT });
  await page.close();

  const again = await openEditor(context);
  await expect(idea(again)).toHaveValue(SCRIPT);
  await again.locator('#clear').click();
  await saved(again).toBeUndefined();
  await again.close();

  const third = await openEditor(context);
  await expect(idea(third)).toHaveValue('');
  await third.close();
});

test('a draft keeps explicit off switches when the style would turn them on', async ({ context }) => {
  const page = await openEditor(context);
  await useVoice(page, '');
  await idea(page).fill(SCRIPT);
  await make(page);
  await page.locator('[data-step="export"]').click();
  await page.locator('#captions').check();
  await page.locator('#captions').uncheck();
  await page.locator('#endline').uncheck();
  await saved(page).toMatchObject({ captions: false, voice: '', endLine: false });
  await page.close();
  const again = await openEditor(context);
  await expect(again.locator('#voice')).toHaveValue('');
  await make(again);
  await again.locator('[data-step="export"]').click();
  await expect(again.locator('#captions')).not.toBeChecked();
  await expect(again.locator('#endline')).not.toBeChecked();
});

test('the draft restores uploaded pictures, narration and music without storing API keys', async ({ context }) => {
  const page = await openEditor(context);
  await idea(page).fill(SCRIPT);
  await page.locator('#key').evaluate((field) => (field.value = 'secret-key'));
  await page.locator('#ownfile').setInputFiles('tests/audio/spoken.wav');
  await expect(page.locator('#voice')).toHaveValue('own');
  await page.locator('#musicfile').setInputFiles('tests/audio/spoken.wav');
  await expect(page.locator('#music')).toHaveValue('own');
  await make(page);
  await page.locator('#scenes li .pic').first().click();
  const asked = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Use your own picture', exact: true }).click();
  await (
    await asked
  ).setFiles({
    name: 'private.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7"/></svg>',
    ),
  });
  await saved(page).toMatchObject({ voice: 'own', mood: 'own', pictures: true });
  expect(JSON.stringify(await stored(page))).not.toContain('secret-key');
  const kept = await storedMedia(page);
  expect(JSON.stringify(kept)).not.toContain('secret-key');
  expect(kept.pictureUses).toEqual([[0, 0, 'own-1']]);
  expect(kept.pictures).toHaveLength(1);
  expect(kept.pictures[0].type).toBe('image/svg+xml');
  expect(kept.voice.type).toMatch(/^audio\//);
  expect(kept.music.size).toBeGreaterThan(0);
  expect(kept.musicName).toBe('spoken.wav');
  expect(kept.musicType).toMatch(/^audio\//);
  await page.close();
  const again = await openEditor(context);
  await expect(again.locator('#draft-note')).toBeHidden();
  await expect(again.locator('#voice')).toHaveValue('own');
  await expect(again.locator('#music')).toHaveValue('own');
  await make(again);
  await expect(again.locator('#scenes li').first().locator('.pic').first()).toHaveAttribute(
    'aria-label',
    'Change the private.svg picture',
  );
  await again.close();
});

test('opening a shared reel does not replace the active draft or clear other storage', async ({ context }) => {
  const page = await openEditor(context);
  await page.evaluate(() => localStorage.setItem('unrelated', 'keep'));
  await idea(page).fill(SCRIPT);
  await saved(page).toMatchObject({ script: SCRIPT });
  await page.close();
  const guest = await context.newPage();
  const hash = await toLink({ script: 'Other words.', look: 'stickman', swaps: [] });
  await guest.goto('/editor.html' + hash);
  await expect(guest.locator('#own')).toBeVisible();
  await guest.goto('/editor.html');
  await guest.waitForFunction(() => window.ready);
  await expect(idea(guest)).toHaveValue(SCRIPT);
  expect(await guest.evaluate(() => localStorage.getItem('unrelated'))).toBe('keep');
});

test('a shared link pasted before autosave leaves the pending draft intact', async ({ context }) => {
  const page = await openEditor(context);
  const hash = await toLink({ script: 'Other words.', look: 'stickman', swaps: [] });
  await page.locator('#script').evaluate(
    (field, { script, hash }) => {
      field.value = script;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      location.hash = hash;
    },
    { script: SCRIPT, hash },
  );
  await expect(page.locator('#own')).toBeVisible();
  await saved(page).toMatchObject({ script: SCRIPT });
  await page.goto('/editor.html');
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue(SCRIPT);
});

test('a broken shared link does not disable draft saving', async ({ page }) => {
  await page.goto(board('Stickman') + '#r=AAAA');
  await page.waitForFunction(() => window.ready);
  await idea(page).fill(SCRIPT);
  await saved(page).toMatchObject({ script: SCRIPT });
});

test('a tab can still recover a legacy draft and immediate edits when IndexedDB is unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  await page.goto(board('Paper'));
  await page.waitForFunction(() => window.ready);
  await page.evaluate(
    (script) => sessionStorage.setItem('pedia.draft', JSON.stringify({ script, look: 'paper', mood: 'calm' })),
    SCRIPT,
  );
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue(SCRIPT);
  await expect(page.locator('#music')).toHaveValue('calm');
  await idea(page).fill('The last edit.');
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue('The last edit.');
  await page.locator('#clear').click();
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue('');
});

test('a draft expires after 30 days and a clear in another tab stays cleared', async ({ context }) => {
  const first = await openEditor(context);
  await idea(first).fill(SCRIPT);
  await saved(first).toMatchObject({ script: SCRIPT });

  const next = await openEditor(context);
  await next.locator('#clear').click();
  await saved(next).toBeUndefined();
  await first.reload();
  await first.waitForFunction(() => window.ready);
  await expect(idea(first)).toHaveValue('');

  await idea(first).fill(SCRIPT);
  await saved(first).toMatchObject({ script: SCRIPT });
  await first.close();
  const later = Date.now() + 31 * 24 * 60 * 60 * 1000;
  await next.addInitScript((then) => {
    Date.now = () => then;
  }, later);
  await next.reload();
  await next.waitForFunction(() => window.ready);
  await expect(idea(next)).toHaveValue('');
  await saved(next).toBeUndefined();
});
