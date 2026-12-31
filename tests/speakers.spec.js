// Two people in a script who talk to each other: the switch, their voices, the reel, its files, a link and the draft.
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { board, idea, open, openOptions, test, useVoice, watch } from './directory.js';

const SCRIPT = 'Anna: Why do cats purr?\nBen: Nobody is quite sure!\nAnna: The dog runs home.';
const LINES = SCRIPT.split('\n');
const talking = (page) => page.getByRole('switch', { name: 'Let Anna and Ben talk to each other' });
const voiceOf = (page, name) => page.getByRole('combobox', { name: `Voice of ${name}` });
const lines = (page) => page.locator('#scenes .line');

async function make(page) {
  await page.getByRole('button', { name: 'Create video' }).click();
  await expect(page.locator('#save')).toHaveText('Save video');
}

// Stands in for the model library. The voice files that it asks for say who reads.
const LIBRARY = `
  export const LogLevel = {}, env = {}, Tensor = class {};
  export const AutoTokenizer = { from_pretrained: async () => () => ({ input_ids: { size: 9 } }) };
  export const StyleTextToSpeech2Model = {
    from_pretrained: async () => async () => ({
      waveform: { data: new Float32Array(24000).fill(0.2) },
      durations: { data: new Array(64).fill(2) },
    }),
  };`;
async function standIn(page) {
  const asked = [];
  const headers = { 'access-control-allow-origin': '*' };
  await page.route('https://cdn.jsdelivr.net/**', (r) =>
    r.fulfill({ contentType: 'text/javascript', headers, body: LIBRARY }),
  );
  await page.route('https://huggingface.co/**', (r) => {
    asked.push(
      ...(r
        .request()
        .url()
        .match(/[a-z]{2}_[a-z]+(?=\.bin)/) ?? []),
    );
    return r.fulfill({ headers, body: Buffer.alloc(510 * 256 * 4) }); // the size of a real voice file
  });
  return asked;
}

test('layout: the switch shows only when two people talk, and fits on the page', async ({ page }) => {
  const issues = watch(page);
  await open(page, board('Cartoon'));
  await idea(page).fill('Coffee has a fake key. It jams the lock.');
  await expect(page.locator('#count')).toContainText('9 words');
  await expect(page.locator('#talk')).toBeHidden();

  await idea(page).fill(SCRIPT);
  await expect(talking(page)).not.toBeChecked(); // "Myth:" and "Fact:" look the same, so nothing changes by itself
  await expect(page.locator('#count')).toContainText('15 words');
  await expect(page.locator('#cast')).toBeHidden();
  await talking(page).check();
  await expect(page.locator('#count')).toContainText('12 words'); // without the names
  await expect(voiceOf(page, 'Anna')).toBeVisible();
  const [first, second] = [await voiceOf(page, 'Anna').inputValue(), await voiceOf(page, 'Ben').inputValue()];
  expect(second).not.toBe(first);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await useVoice(page, '');
  await expect(page.locator('#cast')).toBeHidden();
  await expect(page.locator('#talk-note')).toContainText('choose a voice');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('#talk')).toBeHidden();
  expect(issues).toEqual([]);
});

test('each of the two gets their own voice, and the files know who says what', async ({ page }) => {
  const asked = await standIn(page);
  await open(page, board('Paper'));
  await idea(page).fill(SCRIPT);
  await talking(page).check();
  await voiceOf(page, 'Anna').selectOption('Emma, British');
  await voiceOf(page, 'Ben').selectOption('Fenrir');
  await expect(page.locator('#voice')).toHaveValue('builtin/bf_emma'); // the same choice in both places
  await make(page);
  await expect(page.locator('#say')).toHaveText('Your reel is ready.');
  expect(asked).toEqual(['bf_emma', 'am_fenrir']); // all of Anna's lines come first, so no voice is opened twice
  await expect(lines(page)).toHaveText(LINES);
  await page.locator('[data-step="export"]').click();
  await expect(page.locator('#export-voice')).toHaveText('Emma, British and Fenrir');

  const text = async (button) => {
    const downloading = page.waitForEvent('download');
    await page.locator(button).click();
    return fs.readFileSync(await (await downloading).path(), 'utf8');
  };
  expect(await text('#script-txt')).toBe(SCRIPT); // so it can be pasted again
  const srt = await text('#subtitles');
  expect(srt).toContain('Why do cats purr?');
  expect(srt).not.toMatch(/Anna|Ben/); // these are the captions of the video, and nobody says the names
  expect(await text('#storyboard')).toContain('<b>Ben:</b> Nobody is quite sure!');
});

test('a link and the draft keep the conversation, also with a swapped picture', async ({ page, context }) => {
  await open(page, board('Stickman'));
  await useVoice(page, 'builtin/af_bella');
  await idea(page).fill(SCRIPT);
  await talking(page).check();
  await voiceOf(page, 'Ben').selectOption('Emma, British');
  await useVoice(page, 'builtin/am_fenrir');
  await expect(voiceOf(page, 'Ben')).toHaveValue('builtin/bf_emma'); // chosen by hand, so it stays
  await useVoice(page, '');
  await make(page);
  await page.getByRole('button', { name: 'Change the cat picture' }).click();
  await page.getByRole('searchbox', { name: 'Search pictures' }).fill('rocket');
  await page.locator('.hits').getByRole('button', { name: 'rocket', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Change the rocket picture' })).toBeVisible();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('[data-step="export"]').click();
  await page.getByRole('button', { name: 'Copy a link to this reel' }).click();
  await expect(page.locator('#link')).toHaveText('Link copied');
  const shared = await page.evaluate(() => navigator.clipboard.readText());

  const guest = await context.newPage();
  await open(guest, shared);
  await expect(lines(guest)).toHaveText(LINES);
  await expect(guest.locator('#transcript')).toHaveText(LINES.join(' '));
  await guest.getByRole('button', { name: 'Make your own' }).click();
  await expect(talking(guest)).toBeChecked();
  await guest.close();

  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue(SCRIPT);
  await expect(talking(page)).toBeChecked();
  await useVoice(page, 'builtin/am_fenrir');
  await expect(voiceOf(page, 'Ben')).toHaveValue('builtin/bf_emma');
  await page.evaluate(() => dispatchEvent(new Event('pagehide'))); // saves the draft at once
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(voiceOf(page, 'Anna')).toHaveValue('builtin/am_fenrir');
  await expect(voiceOf(page, 'Ben')).toHaveValue('builtin/bf_emma');
  await useVoice(page, '');
  await make(page);
  await expect(page.getByRole('button', { name: 'Change the rocket picture' })).toBeVisible();
});

test('the person’s own audio reads both, and too many lines are not left out in silence', async ({ page }) => {
  await open(page, board('Paper'));
  await openOptions(page);
  await idea(page).fill(SCRIPT);
  await talking(page).check();
  await page.locator('#ownfile').setInputFiles('tests/audio/spoken.wav');
  await expect(page.locator('#talk-note')).toHaveText('Your own audio is the voice of both.');
  await expect(page.locator('#cast')).toBeHidden();
  await make(page);
  await expect(lines(page)).toHaveText(LINES);

  await page.locator('#again').click();
  await idea(page).fill(Array.from({ length: 43 }, (_, i) => `${i % 2 ? 'Ben' : 'Anna'}: Line ${i}.`).join('\n'));
  await expect(page.locator('#count')).toHaveText('A conversation can have 40 lines. The last 3 are left out.');
});
