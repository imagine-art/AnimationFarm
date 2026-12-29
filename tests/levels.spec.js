// "Music volume" and "Sound effects": the menus, what is kept, and what is really in the sound.
import { expect, test as plain } from '@playwright/test';
import { createServer } from 'vite';
import { board, choose, idea, openOptions, test, useVoice, watch } from './directory.js';

const music = (page) => page.getByLabel('Music volume');
const effects = (page) => page.getByLabel('Sound effects');

async function open(page) {
  await page.goto(board('Paper'));
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill('The cat sleeps all day long. The dog runs home.');
  await choose(page, 'Stickman');
  await openOptions(page);
}

test('the volumes come back in a draft and in a link, and Export shows the one of the music', async ({ page }) => {
  const issues = watch(page);
  await open(page);
  await page.locator('#music').selectOption('calm');
  await music(page).selectOption('Quiet');
  await effects(page).selectOption('Off');
  await page.waitForTimeout(700); // a draft is kept after half a second
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(music(page)).toHaveValue('quiet');
  await expect(effects(page)).toHaveValue('off');

  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void (window.copied = text);
  });
  await page.getByRole('button', { name: 'Create video', exact: true }).click();
  await expect(page.locator('#save')).toBeVisible();
  await page.locator('[data-step="export"]').click();
  await expect(page.locator('#export-music')).toHaveText('Calm, quiet');
  await page.locator('#link').click();
  await expect.poll(() => page.evaluate(() => window.copied)).toContain('#r=');
  const link = await page.evaluate(() => window.copied);

  const other = await page.context().newPage();
  await other.goto(link);
  await other.waitForFunction(() => window.ready); // from here on it listens to a new address
  await expect(other.locator('#own')).toBeVisible();
  await expect(other.locator('#music-level')).toHaveValue('quiet');
  await expect(other.locator('#effects-level')).toHaveValue('off');
  // A link without volumes sets them back to normal.
  const plainLink = await other.evaluate(async () => {
    const text = JSON.stringify({ v: 1, t: 'The dog runs home.', l: 'paper', s: [] });
    const packed = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(packed).arrayBuffer());
    return (
      '#r=' +
      btoa(String.fromCharCode(...bytes))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '')
    );
  });
  await other.evaluate((hash) => (location.hash = hash), plainLink);
  await expect(other.locator('#music-level')).toHaveValue('normal');
  await expect(other.locator('#effects-level')).toHaveValue('normal');
  expect(issues).toEqual([]);
});

test('a volume that would change nothing cannot be chosen', async ({ page }) => {
  await open(page);
  await music(page).selectOption('Loud');
  await page.locator('#music').selectOption('none');
  await expect(music(page)).toBeDisabled();
  await expect(effects(page)).toBeEnabled();
  await page.locator('#music').selectOption('auto');
  await expect(music(page)).toBeEnabled();
  await expect(music(page)).toHaveValue('loud'); // and it is not forgotten
});

test('AI video has no sound effects, so their volume waits for another look', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.length) return;
    const draft = { script: 'The dog runs home.', look: 'film', mood: 'auto', levels: { effects: 'quiet' }, voice: '' };
    sessionStorage.setItem('pedia.draft', JSON.stringify(draft));
  });
  await page.goto('editor.html');
  await page.waitForFunction(() => window.ready);
  await openOptions(page);
  await expect(effects(page)).toBeDisabled();
  await expect(music(page)).toBeEnabled();
  await choose(page, 'Paper');
  await expect(effects(page)).toBeEnabled();
  await expect(effects(page)).toHaveValue('quiet');
});

test('layout: the volumes fit, also on a phone', async ({ page }) => {
  await open(page);
  for (const menu of [music(page), effects(page)]) {
    await expect(menu).toBeVisible();
    expect((await menu.boundingBox()).height).toBeGreaterThanOrEqual(40);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

plain.describe('the mix, without the page around it', () => {
  let server;
  plain.beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
    await server.listen();
  });
  plain.afterAll(async () => server?.close());
  plain.beforeEach(async ({ page }) => {
    await page.route('**/levels.html', (r) => r.fulfill({ contentType: 'text/html', body: '' }));
    await page.route('**/src/modules/save/index.js*', (r) =>
      r.fulfill({ contentType: 'text/javascript', body: 'export const saveVideo = ({audio}) => ({blob: audio})' }),
    );
    await page.goto(server.resolvedUrls.local[0] + 'levels.html');
  });

  // The voice is a tone of 1000 Hz and the music one of 300 Hz, so each can be measured in the finished sound.
  plain('the music goes 6 dB down or up next to the voice, and the whole stays equally loud', async ({ page }) => {
    const heard = await page.evaluate(async () => {
      const { soundtrack } = await import('/src/conductor.js');
      const { lufs } = await import('/src/modules/sound/loudness.js');
      const tone = (hz, seconds, size) => {
        const audio = new AudioBuffer({ length: seconds * 48000, numberOfChannels: 2, sampleRate: 48000 });
        for (const c of [0, 1])
          audio.getChannelData(c).forEach((_, i, all) => (all[i] = size * Math.sin((2 * Math.PI * hz * i) / 48000)));
        return audio;
      };
      const size = (samples, hz) => {
        let [a, b] = [0, 0];
        for (let i = 48000; i < 96000; i++) {
          a += samples[i] * Math.sin((2 * Math.PI * hz * i) / 48000);
          b += samples[i] * Math.cos((2 * Math.PI * hz * i) / 48000);
        }
        return Math.hypot(a, b);
      };
      const board = { duration: 4, scenes: [{ start: 0, speakAt: 0, props: [] }] };
      const clips = [{ audio: tone(1000, 4, 0.2) }];
      const answer = {};
      for (const level of ['quiet', 'normal', 'loud']) {
        const mix = await soundtrack(board, 'paper', clips, 'own', tone(300, 4, 0.1), { music: level });
        const channels = [0, 1].map((c) => mix.getChannelData(c));
        answer[level] = {
          apart: 20 * Math.log10(size(channels[0], 300) / size(channels[0], 1000)),
          loud: lufs(channels, 48000),
        };
      }
      return answer;
    });
    expect(heard.quiet.apart - heard.normal.apart).toBeCloseTo(-6.02, 1);
    expect(heard.loud.apart - heard.normal.apart).toBeCloseTo(6.02, 1);
    for (const { loud } of Object.values(heard)) expect(Math.abs(loud + 14)).toBeLessThan(0.3);
  });

  plain('Off leaves out only the effects, and normal changes no sample', async ({ page }) => {
    const heard = await page.evaluate(async () => {
      const { soundtrack } = await import('/src/conductor.js');
      const scenes = [
        { start: 0, speakAt: 0, props: [{ motion: 'pop' }] },
        { start: 1, speakAt: 1, props: [] },
      ];
      const board = { duration: 2, scenes };
      const quietBoard = { duration: 2, scenes: [{ start: 0, speakAt: 0, props: [] }] };
      // A track of our own, because Chrome plays the notes of the built-in music a hair differently each time.
      const track = new AudioBuffer({ length: 96000, numberOfChannels: 2, sampleRate: 48000 });
      for (const c of [0, 1]) track.getChannelData(c).forEach((_, i, all) => (all[i] = 0.1 * Math.sin(i / 20)));
      const make = async (reel, mood, levels) =>
        (await soundtrack(reel, 'paper', [], mood, track, levels)).getChannelData(0);
      const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
      return {
        silent: (await make(board, 'none', { effects: 'off' })).every((v) => v === 0),
        effectsAlone: (await make(board, 'none', {})).some((v) => Math.abs(v) > 0.01),
        musicStays: same(await make(board, 'own', { effects: 'off' }), await make(quietBoard, 'own')),
        normal: same(await make(board, 'own', { music: 'normal', effects: 'normal' }), await make(board, 'own')),
        nothing: same(await make(board, 'own', {}), await make(board, 'own')),
        louder: !same(await make(board, 'own', { effects: 'loud' }), await make(board, 'own')),
      };
    });
    expect(heard).toEqual({
      silent: true,
      effectsAlone: true,
      musicStays: true,
      normal: true,
      nothing: true,
      louder: true,
    });
  });

  plain('the saved video has the same volumes as the preview', async ({ page }) => {
    const same = await page.evaluate(async () => {
      const { saveReel, soundOf } = await import('/src/conductor.js');
      const scenes = [{ line: 'Hello', start: 0, speakAt: 0, props: [] }];
      const clip = new AudioBuffer({ length: 48000, sampleRate: 48000 });
      clip.getChannelData(0).forEach((_, i, all) => (all[i] = 0.2 * Math.sin(i / 8)));
      const track = { audio: new AudioBuffer({ length: 48000, numberOfChannels: 2, sampleRate: 48000 }) };
      for (const c of [0, 1]) track.audio.getChannelData(c).forEach((_, i, all) => (all[i] = 0.1 * Math.sin(i / 20)));
      const what = {
        board: { duration: 1, scenes },
        look: 'film',
        film: {},
        clips: [{ audio: clip }],
        mood: 'own',
        track,
      };
      const heard = async (levels) => (await soundOf({ ...what, levels })).getChannelData(0);
      const saved = (await saveReel({ ...what, levels: { music: 'loud' } })).blob.getChannelData(0);
      const [loud, normal] = [await heard({ music: 'loud' }), await heard({})];
      return [saved.every((v, i) => v === loud[i]), saved.every((v, i) => v === normal[i])];
    });
    expect(same).toEqual([true, false]);
  });
});
