// The "How to say it" window, with a pretend Voicebox that writes down what it was asked to read.
import { expect } from '@playwright/test';
import { board, choose, idea, open, test, useVoice, watch } from './directory.js';

// One second of silence, 24 kHz and one channel.
function wav() {
  const data = Buffer.alloc(44 + 48000);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + 48000, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(24000, 24);
  data.writeUInt32LE(48000, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(48000, 40);
  for (let i = 0; i < 24000; i++) data.writeInt16LE(Math.round(Math.sin(i / 12) * 9000), 44 + i * 2);
  return data;
}
async function openBoard(page) {
  const asked = [];
  await page.route('**/local/status', (route) => route.fulfill({ json: { voices: [{ id: 'test', name: 'Test' }] } }));
  await page.route('**/local/voice', (route) => {
    asked.push(route.request().postDataJSON().text);
    return route.fulfill({ contentType: 'audio/wav', body: wav() });
  });
  await open(page, board());
  return asked;
}
const fix = (page) => page.getByRole('button', { name: 'Fix how a word is said' });
const dialog = (page) => page.getByRole('dialog', { name: 'How to say it' });

test('the voice reads the new spelling, the captions keep the word, and the browser remembers it', async ({ page }) => {
  const issues = watch(page);
  const asked = await openBoard(page);
  await useVoice(page, 'local/test');
  await idea(page).fill('Meet Nguyen today. He writes SQL.');
  await fix(page).click();
  const box = dialog(page);
  await box.getByLabel('Word in your script').fill('Nguyen');
  await box.getByLabel('Say it like').fill('win');
  await box.getByRole('button', { name: 'Listen' }).click();
  await expect.poll(() => asked).toEqual(['win']);
  await box.getByRole('button', { name: 'Add a word' }).click();
  await box.getByLabel('Word in your script').nth(1).fill('SQL');
  await box.getByLabel('Say it like').nth(1).fill('ess queue ell');
  await box.getByRole('button', { name: 'Close' }).click();

  await choose(page, 'Paper');
  await page.locator('#make').click();
  await expect(page.locator('#say')).toHaveText('Your reel is ready.');
  expect(asked.slice(1)).toEqual(['Meet win today.', 'He writes ess queue ell.']);
  await expect(page.locator('#scenes')).toContainText('Nguyen');

  await open(page, board());
  await useVoice(page, 'local/test');
  await fix(page).click();
  await expect(box.getByLabel('Say it like').first()).toHaveValue('win');
  await box.getByRole('button', { name: 'Remove Nguyen' }).click();
  await expect(box.getByLabel('Word in your script')).toHaveValue('SQL');
  await expect(box.getByLabel('Word in your script')).toBeFocused();
  expect(issues).toEqual([]);
});

test('a built-in voice lists the words it has to guess', async ({ page }) => {
  await openBoard(page);
  await useVoice(page, 'builtin/af_bella');
  await idea(page).fill('Kubernetes is not coffee.');
  await fix(page).click();
  const box = dialog(page);
  await expect(box.locator('#guesses')).toHaveText('The voice has to guess these: Kubernetes ');
  await box.getByRole('button', { name: 'Kubernetes', exact: true }).click();
  await expect(box.getByLabel('Word in your script')).toHaveValue('Kubernetes');
  await expect(box.getByLabel('Say it like')).toBeFocused();
  await expect(box.locator('#guesses')).toBeHidden();
});

test('no voice and an own recording have nothing to fix', async ({ page }) => {
  await openBoard(page);
  await useVoice(page, 'local/test');
  await expect(fix(page)).toBeVisible();
  await useVoice(page, '');
  await expect(fix(page)).toBeHidden();
});

test('the layout of the window fits the screen', async ({ page }, info) => {
  await openBoard(page);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await useVoice(page, 'builtin/af_bella');
    await idea(page).fill('Kubernetes and Saoirse drink coffee.');
    await fix(page).click();
    const box = dialog(page);
    await box.getByLabel('Word in your script').first().fill('Nguyen');
    await box.getByLabel('Say it like').first().fill('win');
    await expect(box.locator('#guesses')).toBeVisible();
    expect(await box.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`sayings-${width}.png`) });
    await box.getByRole('button', { name: 'Close' }).click();
  }
});
