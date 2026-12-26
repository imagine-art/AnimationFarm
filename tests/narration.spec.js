import { expect } from '@playwright/test';
import { board, idea, open, outsideOf, test, useVoice } from './directory.js';

const script = 'The cat sleeps all day long. The dog runs home. A small bird sings a very long song.';

// Use a local tone instead of requesting a real microphone. The worklet, playback and editor are real.
async function prepare(page, mode = 'tone') {
  await page.addInitScript((mode) => {
    navigator.mediaDevices.getUserMedia = async () => {
      if (mode === 'denied') throw new DOMException('Blocked', 'NotAllowedError');
      const context = new AudioContext();
      const output = context.createMediaStreamDestination();
      const tone = context.createOscillator();
      tone.connect(output);
      if (mode !== 'silent') tone.start();
      await context.resume();
      window.track = output.stream.getAudioTracks()[0];
      if (mode === 'late') await new Promise((resolve) => (window.allow = resolve));
      return output.stream;
    };
  }, mode);
  await open(page, board('Stickman'));
  await useVoice(page, '');
  if (mode === 'retake') {
    await page.locator('#ownfile').setInputFiles('tests/audio/spoken.mp3');
    await expect(page.locator('#voicenote')).toContainText('spoken.mp3');
  }
  await idea(page).fill(script);
  await page.locator('#record-voice').click();
  await expect(page.locator('#read-along')).toHaveText(script);
  expect(await page.evaluate(() => !!window.track)).toBe(false);
  await page.locator('#begin-take').click();
}

test('record narration, pause, listen and use it in a reel (layout)', async ({ page, baseURL }) => {
  const outside = outsideOf(page, baseURL);
  await prepare(page);
  await expect(page.locator('#elapsed')).toHaveText('0:01 / 3:00');
  await page.locator('#pause-take').click();
  await expect(page.locator('#pause-take')).toHaveText('Resume');
  await expect(page.locator('#voice')).toHaveValue('');
  expect(await page.locator('#record-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.locator('#pause-take').click();
  await expect(page.locator('#elapsed')).toHaveText('0:02 / 3:00');
  await page.locator('#end-take').click();
  await page.locator('#listen-take').click();
  await expect(page.locator('#listen-take')).toHaveText('Stop listening');
  expect(await page.evaluate(() => window.track.readyState)).toBe('ended');
  await page.locator('#keep-take').click();
  await expect(page.locator('#voicenote')).toHaveText('Your reel uses your recording.');
  await expect(page.locator('#voice')).toHaveValue('own');
  await page.locator('#make').click();
  await expect(page.locator('#say')).toHaveText('Your reel is ready.');
  expect(outside).toEqual([]);
});

test('a cancelled retake leaves the original file selected', async ({ page }) => {
  await prepare(page, 'retake');
  await expect(page.locator('#elapsed')).toHaveText('0:01 / 3:00');
  await page.locator('#end-take').click();
  await page.locator('#begin-take').click();
  await expect(page.locator('#pause-take')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.track.readyState)).toBe('ended');
  await expect(page.locator('#voice')).toHaveValue('own');
  await expect(page.locator('#voicenote')).toContainText('spoken.mp3');
});

test('a microphone allowed after closing is immediately released', async ({ page }) => {
  await prepare(page, 'late');
  await page.waitForFunction(() => !!window.allow);
  await page.locator('#record-dialog .close').click();
  await page.evaluate(() => window.allow());
  await expect.poll(() => page.evaluate(() => window.track.readyState)).toBe('ended');
  await expect(page.locator('#voice')).toHaveValue('');
});

test('denying access leaves audio upload available', async ({ page }) => {
  await prepare(page, 'denied');
  await expect(page.locator('#mic-note')).toContainText('denied');
  await page.keyboard.press('Escape');
  await page.locator('#ownfile').setInputFiles('tests/audio/spoken.mp3');
  await expect(page.locator('#voicenote')).toContainText('spoken.mp3');
});

test('silent takes are rejected and a lost device can be retried', async ({ page }) => {
  await prepare(page, 'silent');
  await expect(page.locator('#elapsed')).toHaveText('0:01 / 3:00');
  await page.locator('#end-take').click();
  await expect(page.locator('#mic-note')).toContainText('No clear audio');
  await page.locator('#begin-take').click();
  await expect(page.locator('#pause-take')).toBeVisible();
  await page.evaluate(() => window.track.dispatchEvent(new Event('ended')));
  await expect(page.locator('#mic-note')).toContainText('disconnected');
  await expect(page.locator('#begin-take')).toBeVisible();
  expect(await page.evaluate(() => window.track.readyState)).toBe('ended');
});

test('a tap beside the dialog does not throw away a take', async ({ page }) => {
  await prepare(page);
  await expect(page.locator('#elapsed')).toHaveText('0:01 / 3:00');
  await page.mouse.click(5, 5);
  await expect(page.locator('#record-dialog')).toBeVisible();
  await page.locator('#end-take').click();
  await expect(page.locator('#keep-take')).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.locator('#keep-take')).toBeVisible();
  await page.locator('#record-dialog .close').click();
  await page.locator('#record-voice').click();
  await page.mouse.click(5, 5);
  await expect(page.locator('#record-dialog')).toBeHidden();
});

test('the screen stays on only while a take is being recorded', async ({ page }) => {
  await page.addInitScript(() => {
    window.awake = 0;
    const request = async () => {
      window.awake++;
      return { release: async () => window.awake-- };
    };
    Object.defineProperty(navigator, 'wakeLock', { value: { request } });
  });
  const awake = () => page.evaluate(() => window.awake);
  await prepare(page);
  await expect.poll(awake).toBe(1);
  await page.locator('#pause-take').click();
  await page.locator('#pause-take').click();
  expect(await awake()).toBe(1);
  await expect(page.locator('#elapsed')).toHaveText('0:01 / 3:00');
  await page.locator('#end-take').click();
  await expect.poll(awake).toBe(0);
  await page.locator('#begin-take').click();
  await expect.poll(awake).toBe(1);
  await page.keyboard.press('Escape');
  await expect.poll(awake).toBe(0);
});
