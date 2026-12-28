// The editor listens to the person's own recording, so that the captions follow the words they said.
// A made-up listener stands in for the speech recognition model, so the test knows what was heard and when.
// tests/audio/spoken.wav is made-up speech: three sentences at 0.5, 2.6 and 4.3 seconds, and the last one ends at 6.2.
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { board, choose, idea, test, useVoice, watch } from './directory.js';

const FILE = 'tests/audio/spoken.wav';
const SCRIPT = 'The cat sleeps all day long. The dog runs home. A small bird sings a very long song.';
// What the model hears, with a mistake in each sentence: word, start, end in seconds.
const HEARD = (
  'The 0.5 0.7, cat 0.7 0.9, sleeps 0.9 1.3, all 1.7 1.8, day 1.8 1.9, long. 1.9 2.1, ' +
  'The 2.64 2.8, dock 2.8 3.1, runs 3.1 3.4, home. 3.4 3.8, ' +
  'A 4.3 4.4, small 4.4 4.7, bird 4.7 4.9, sings 4.9 5.25, a 5.3 5.4, fairy 5.4 5.7, long 5.7 5.9, song. 5.9 6.2'
)
  .split(', ')
  .map((said) => {
    const [text, start, end] = said.split(' ');
    return { text, start: Number(start), end: Number(end) };
  });

// The made-up listener says how far it got, waits until the test lets it finish, then answers.
// The real listener's own file still loads: only the worker it starts is made up.
function listener(page, answer) {
  const worker = `const finished = new URL('/finish-listening', import.meta.url);
  self.onmessage = async () => {
    self.postMessage({ progress: 0.5 });
    while ((await (await fetch(finished)).text()) !== 'yes') await new Promise((done) => setTimeout(done, 100));
    self.postMessage(${JSON.stringify(answer)});
  };`;
  let finished = false;
  return Promise.all([
    page.route(/\/listen[^/]*\.js/, (route) =>
      route.request().url().includes('/listen-worker')
        ? route.fulfill({ contentType: 'text/javascript', body: worker })
        : route.continue(),
    ),
    page.route('**/finish-listening', (route) => route.fulfill({ body: finished ? 'yes' : 'no' })),
  ]).then(() => () => (finished = true));
}

async function open(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill(SCRIPT);
  await choose(page, 'Stickman');
}
async function subtitles(page) {
  const step = page.locator('body[data-state="done"] #steps [data-step="export"]');
  await expect(step).toBeEnabled();
  await step.press('Enter');
  const ready = page.waitForEvent('download');
  await page.locator('#subtitles').click();
  const srt = fs
    .readFileSync(await (await ready).path(), 'utf8')
    .trim()
    .replaceAll('\r', '')
    .split('\n\n');
  // { 'all day long.': seconds }
  return Object.fromEntries(
    srt.map((cue) => {
      const [, time, ...text] = cue.split('\n');
      const [h, m, s] = time.split(' --> ')[0].replace(',', '.').split(':');
      return [text.join(' '), h * 3600 + m * 60 + Number(s)];
    }),
  );
}

test('the captions follow the words heard in your own recording, and Create waits for them', async ({ page }) => {
  const issues = watch(page);
  const finish = await listener(page, { words: HEARD });
  await open(page);
  await page.locator('#ownfile').setInputFiles(FILE);
  await expect(page.locator('#voicenote')).toHaveText('Your reel uses spoken.wav. Timing the captions to your words.');

  await page.locator('#make').click();
  await expect(page.locator('#say')).toHaveText('Listening to your recording 50%');
  await expect(page.locator('body')).toHaveAttribute('data-state', 'making');
  finish();
  await expect(page.locator('#voicenote')).toHaveText('Your reel uses spoken.wav. The captions follow your words.');

  // A caption in the middle of a line starts with its first word. Each line's first caption starts with the scene.
  const at = await subtitles(page);
  expect(Object.keys(at)).toEqual([
    'The cat sleeps',
    'all day long.',
    'The dog runs home.',
    'A small bird sings',
    'a very long song.',
  ]);
  expect(at['a very long song.'] - at['all day long.']).toBeCloseTo(5.3 - 1.7, 2);
  // Each scene starts in the middle of the pause before its line, as before
  expect(at['The dog runs home.'] - at['all day long.']).toBeCloseTo((2.1 + 2.64) / 2 - 1.7, 1);
  expect(at['A small bird sings'] - at['all day long.']).toBeCloseTo((3.8 + 4.3) / 2 - 1.7, 1);
  expect(issues).toEqual([]);
});

test('when listening fails, the captions are estimated as before', async ({ page }) => {
  const issues = watch(page);
  const finish = await listener(page, { error: 'No connection' });
  await open(page);
  await page.locator('#ownfile').setInputFiles(FILE);
  await expect(page.locator('#voicenote')).toHaveText('Your reel uses spoken.wav. Timing the captions to your words.');
  finish();
  await expect(page.locator('#voicenote')).toHaveText('Your reel uses spoken.wav.');

  await page.locator('#make').click();
  const at = await subtitles(page);
  // The estimate spreads the words of a line by their length, so "all" does not start at 1.7
  expect(Math.abs(at['a very long song.'] - at['all day long.'] - (5.3 - 1.7))).toBeGreaterThan(0.1);
  expect(issues).toEqual([]);
});

test('the editor stops listening to a recording that is no longer the voice', async ({ page }) => {
  const finish = await listener(page, { words: HEARD });
  await open(page);
  await page.locator('#ownfile').setInputFiles(FILE);
  await expect(page.locator('#voicenote')).toContainText('Timing the captions');
  await useVoice(page, '');
  finish();
  await page.locator('#make').click();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'done');
  await expect(page.locator('#say')).not.toContainText('Listening');
});

test('Stop while listening goes back to the script, and the captions still follow the words', async ({ page }) => {
  const finish = await listener(page, { words: HEARD });
  await open(page);
  await page.locator('#ownfile').setInputFiles(FILE);
  await page.locator('#make').click();
  await expect(page.locator('#say')).toHaveText('Listening to your recording 50%');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'write');
  finish();
  await expect(page.locator('#voicenote')).toHaveText('Your reel uses spoken.wav. The captions follow your words.');
  await expect(page.locator('body')).toHaveAttribute('data-state', 'write'); // the reel was not made after all
  await page.locator('#make').click();
  await expect(page.locator('#stop')).toBeHidden();
  const at = await subtitles(page);
  expect(at['a very long song.'] - at['all day long.']).toBeCloseTo(5.3 - 1.7, 2);
});
