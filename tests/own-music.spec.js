// "Use my own music": the menu, the messages, and a track that is really in the reel. It never leaves the device.
import fs from 'node:fs';
import { expect, test as plain } from '@playwright/test';
import { createServer } from 'vite';
import { board, choose, idea, openOptions, outsideOf, test, useVoice, watch } from './directory.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const menu = (page) => page.locator('#music');
const note = (page) => page.locator('#musicnote');
const TONE = 1000; // Hz. None of our own music has a steady one

// A WAV with one tone, or with silence when size is 0.
function wav(name, seconds, { size = 0.5, rate = 8000 } = {}) {
  const buffer = Buffer.alloc(44 + seconds * rate);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + seconds * rate, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(seconds * rate, 40);
  for (let i = 0; i < seconds * rate; i++)
    buffer[44 + i] = 128 + Math.round(127 * size * Math.sin((2 * Math.PI * TONE * i) / rate));
  return { name, mimeType: 'audio/wav', buffer };
}
const SONG = wav('my song.wav', 2);

async function open(page, { audioFallback = false } = {}) {
  // Keeps the last sound that went to the speakers.
  await page.addInitScript((audioFallback) => {
    if (audioFallback && !window.OfflineAudioContext) {
      class TestAudioBuffer {
        constructor({ length, sampleRate, numberOfChannels }) {
          this.sampleRate = sampleRate;
          this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
        }
        getChannelData(channel) {
          return this.channels[channel];
        }
        copyToChannel(samples, channel) {
          this.channels[channel].set(samples);
        }
      }
      window.AudioBuffer = TestAudioBuffer;
      window.OfflineAudioContext = class {
        async decodeAudioData() {
          const samples = Float32Array.from({ length: 16000 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 8000));
          return { duration: 2, numberOfChannels: 1, getChannelData: () => samples };
        }
      };
      window.AudioContext ??= class {};
      window.AudioBufferSourceNode ??= class {
        start() {}
      };
    }
    const source = window.AudioBufferSourceNode;
    if (!source) return;
    const start = source.prototype.start;
    source.prototype.start = function (...args) {
      if (this.context instanceof AudioContext) window.played = this.buffer;
      return start?.apply(this, args);
    };
  }, audioFallback);
  await page.goto(board('Paper')); // Firefox can start without WebGL on the test runner.
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('It is what it is. That was all of it.'); // no pictures, so no other sounds
  await choose(page, 'Stickman');
  await openOptions(page);
}
// Chooses it the way a person does, with a click in the open list.
async function pick(page, file) {
  const asked = page.waitForEvent('filechooser');
  await menu(page).click();
  await menu(page).locator('option', { hasText: 'Use my own music' }).click();
  const chooser = await asked;
  if (file) await chooser.setFiles(file);
}
async function make(page) {
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
}
// The main tone in the seconds from `from` to `to` of what is playing.
const toneAt = (page, from, to) =>
  page.evaluate(
    ([from, to]) => {
      const samples = window.played?.getChannelData(0).subarray(from * 48000, to * 48000) ?? [];
      let turns = 0;
      for (let i = 1; i < samples.length; i++) if (samples[i - 1] < 0 !== samples[i] < 0) turns++;
      return Math.round(turns / 2 / (to - from) / 50) * 50;
    },
    [from, to],
  );

test('a track plays in the sample and under the whole reel, and nothing is sent', async ({ page, baseURL }) => {
  const issues = watch(page);
  const outside = outsideOf(page, baseURL);
  await open(page);
  await pick(page, SONG);
  await expect(menu(page)).toHaveValue('own');
  await expect(note(page)).toHaveText('Your reel uses my song.wav. A link to it leaves this music out.');
  await button(page, 'Play sample').click();
  await expect.poll(() => toneAt(page, 0.5, 1.5)).toBe(TONE);
  await page.evaluate(() => (window.played = undefined));
  await make(page);
  await expect.poll(() => toneAt(page, 0.5, 1.5)).toBe(TONE);
  const length = await page.evaluate(() => window.played.duration);
  expect(length).toBeGreaterThan(3); // the file lasts 2 seconds, so it has started again
  expect(await toneAt(page, 2.1, length - 0.5)).toBe(TONE);
  await expect(page.locator('#export-music')).toHaveText('my song.wav');
  expect(outside).toEqual([]);
  expect(issues).toEqual([]);
});

test('closing the file chooser keeps the choice from before, and another choice leaves the track', async ({ page }) => {
  await open(page);
  await menu(page).selectOption('calm');
  await pick(page);
  await expect(menu(page)).toHaveValue('calm');
  await expect(button(page, 'Choose another file')).toBeHidden();
  await pick(page, SONG);
  await expect(menu(page)).toHaveValue('own');
  const asked = page.waitForEvent('filechooser');
  await button(page, 'Choose another file').click();
  await (await asked).setFiles({ ...SONG, name: 'second.wav' });
  await expect(note(page)).toContainText('second.wav');
  await menu(page).selectOption('calm');
  await expect(note(page)).toHaveText('');
  await make(page);
  await expect(page.locator('#export-music')).toHaveText('Calm');
  await page.waitForFunction(() => window.played);
  expect(await toneAt(page, 0.5, 1.5)).not.toBe(TONE);
});

test('a file that cannot be used says why, and the music from before stays', async ({ page }, info) => {
  const huge = info.outputPath('huge.wav'); // Playwright sends a file this big only from the disk
  fs.writeFileSync(huge, Buffer.alloc(50 * 1024 * 1024 + 1));
  await open(page);
  await menu(page).selectOption('quest');
  const unreadable = 'That music could not be opened. Try an MP3, WAV or M4A.';
  for (const [file, words] of [
    [{ name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('These are only words.') }, unreadable],
    [wav('silence.wav', 1, { size: 0 }), unreadable],
    [wav('mix.wav', 605), 'That track is longer than 10 minutes. Please use a shorter one.'],
    [huge, 'That file is bigger than 50 MB. Please use a smaller one, like an MP3.'],
  ]) {
    await pick(page, file);
    await expect(note(page), words).toHaveText(words);
    await expect(menu(page)).toHaveValue('quest');
  }
  await make(page);
  await expect(page.locator('#export-music')).toHaveText('Quest');
});

async function createWhileOpeningMusic(page) {
  await page.addInitScript(() => {
    const decode = OfflineAudioContext.prototype.decodeAudioData;
    const held = new Promise((done) => (window.letGo = done));
    OfflineAudioContext.prototype.decodeAudioData = async function (...args) {
      await held;
      return decode.apply(this, args);
    };
  });
  await open(page);
  await pick(page, SONG);
  await expect(note(page)).toHaveText('Opening your music');
  await button(page, 'Create video').click();
}

test('a pending Create does not interrupt the recorder', async ({ page }) => {
  await createWhileOpeningMusic(page);
  await page.locator('#record-voice').click();
  await page.evaluate(() => window.letGo());
  await expect(menu(page)).toHaveValue('own');
  await expect(page.locator('#record-dialog')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'write');
});

test('Create video waits for a track that is still being opened', async ({ page }) => {
  await createWhileOpeningMusic(page);
  await page.waitForTimeout(500);
  await expect(button(page, 'Save video')).toBeHidden();
  await page.evaluate(() => window.letGo());
  await expect(button(page, 'Save video')).toBeVisible();
  await expect.poll(() => toneAt(page, 0.5, 1.5)).toBe(TONE);
});

test('a link and a new visit go back to the music of the style', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await pick(page, SONG);
  await expect(menu(page)).toHaveValue('own');
  await make(page);
  await button(page, 'Copy a link to this reel').click();
  await expect(button(page, 'Link copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const other = await context.newPage();
  await other.goto(link);
  await other.waitForFunction(() => window.ready);
  await expect(button(other, 'Make your own')).toBeVisible();
  await expect(menu(other)).toHaveValue('auto');
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(menu(page)).toHaveValue('auto');
  await expect(note(page)).toHaveText('');
});

test('layout: the music menu and its note fit on every screen', async ({ page }) => {
  await open(page);
  await pick(page, { ...SONG, name: `${'a very long name '.repeat(6)}.wav` });
  await expect(menu(page)).toHaveValue('own');
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    const boxes = await page.locator('.music').evaluate((part) => {
      const { left, right } = part.getBoundingClientRect();
      return [...part.querySelectorAll('select, button, span')].map((el) => {
        const box = el.getBoundingClientRect();
        return box.left >= left - 1 && box.right <= right + 1;
      });
    });
    expect(boxes, `at ${width}`).not.toContain(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

// ---------- the mix, without the page around it ----------
plain.describe('mix', () => {
  let server;
  plain.beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
    await server.listen();
  });
  plain.afterAll(async () => server?.close());

  plain(
    'a track is as loud as our own music whatever the file, and the saved video has the same sound',
    async ({ page }) => {
      await page.route('**/mix.html', (r) => r.fulfill({ contentType: 'text/html', body: '' }));
      await page.route('**/src/modules/save/index.js*', (r) =>
        r.fulfill({ contentType: 'text/javascript', body: 'export const saveVideo = ({audio}) => ({blob: audio})' }),
      );
      await page.goto(server.resolvedUrls.local[0] + 'mix.html');
      const heard = await page.evaluate(
        async (song) => {
          const reel = await import('/src/conductor.js');
          const { lufs } = await import('/src/modules/sound/loudness.js');
          const loud = (audio) => lufs([0, 1].map((c) => audio.getChannelData(c)));
          const own = async (gain) => {
            const bytes = Uint8Array.from(song, (v) => 128 + (v - 128) * gain);
            bytes.set(song.slice(0, 44));
            return reel.openOwnMusic(new File([bytes], 'song.wav', { type: 'audio/wav' }));
          };
          const [full, soft] = [await own(1), await own(0.1)];
          const ours = await Promise.all(['curious', 'calm', 'quest'].map((mood) => reel.musicSample('toy', mood)));
          const board = { duration: 5, scenes: [{ line: 'Hello', start: 0, speakAt: 0, props: [] }] };
          const mix = await reel.soundtrack(board, 'toy', [], 'own', full);
          const { blob } = await reel.saveReel({ board, look: 'film', film: {}, mood: 'own', track: { audio: full } });
          const same = blob.getChannelData(0).every((v, i) => Math.abs(v - mix.getChannelData(0)[i]) < 1e-4);
          return {
            full: loud(full),
            soft: loud(soft),
            ours: ours.map(loud),
            same,
            end: Math.abs(mix.getChannelData(0).at(-1)),
          };
        },
        [...SONG.buffer],
      );
      expect(Math.abs(heard.full - heard.soft)).toBeLessThan(0.5);
      const [least, most] = [Math.min(...heard.ours), Math.max(...heard.ours)];
      expect(heard.full, `ours are ${heard.ours}`).toBeGreaterThan(least - 2);
      expect(heard.full, `ours are ${heard.ours}`).toBeLessThan(most + 2);
      expect(heard.same).toBe(true);
      expect(heard.end).toBeLessThan(0.01);
    },
  );
});

test('every browser: an uploaded track is restored after reloading the editor', async ({ page }) => {
  const errors = watch(page);
  await open(page, { audioFallback: true });
  await page.locator('#musicfile').setInputFiles(SONG);
  await expect(menu(page)).toHaveValue('own');
  await page.waitForFunction(async () => {
    try {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('animationfarm-drafts');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const saved = await new Promise((resolve) => {
        const request = db.transaction('drafts').objectStore('drafts').get('active');
        request.onsuccess = () =>
          resolve(
            request.result?.media?.music instanceof ArrayBuffer && request.result?.media?.musicName === 'my song.wav',
          );
        request.onerror = () => resolve(false);
      });
      db.close();
      return saved && sessionStorage.getItem('pedia.draft') === null;
    } catch {
      return false;
    }
  });
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(menu(page)).toHaveValue('own');
  await expect(note(page)).toContainText('my song.wav');
  expect(errors).toEqual([]);
});

test('a track is still there after trying other music', async ({ page }) => {
  await open(page);
  await pick(page, SONG);
  await expect(menu(page)).toHaveValue('own');
  await menu(page).selectOption('calm');
  await menu(page).selectOption('own');
  await expect(menu(page)).toHaveValue('own');
  await expect(note(page)).toContainText('my song.wav');
  await expect(button(page, 'Choose another file')).toBeVisible();
});
