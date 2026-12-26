// Compare the real offline mix before it reaches either the speaker or the encoder.
import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

let server;
test.describe.configure({ mode: 'default' });
test.beforeAll(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
  await server.listen();
});
test.afterAll(async () => server?.close());

test.beforeEach(async ({ page }) => {
  await page.route('**/music.html', (r) => r.fulfill({ contentType: 'text/html', body: '<div id="heard"></div>' }));
  await page.goto(server.resolvedUrls.local[0] + 'music.html');
});

test('Auto follows the look and the chosen music reaches the video encoder', async ({ page }) => {
  await page.route('**/src/modules/save/index.js*', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: 'export const saveVideo = ({audio}) => ({blob: audio})' }),
  );
  const result = await page.evaluate(async () => {
    const { soundtrack, saveReel } = await import('/src/conductor.js');
    const board = { duration: 1, scenes: [{ line: 'Hello', props: [] }] };
    const play = async (look, mood) => (await soundtrack(board, look, [], mood)).getChannelData(0);
    const curious = await play('pixel', 'curious');
    const quest = await play('cartoon', 'quest');
    const calm = await play('cartoon', 'calm');
    const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.0001);
    const { blob } = await saveReel({ board, look: 'film', film: {}, mood: 'calm' });
    return {
      default: same(curious, await play('cartoon')),
      pixel: same(quest, await play('pixel', 'auto')),
      distinct: !same(curious, quest) && !same(calm, curious) && !same(calm, quest),
      saved: same(calm, blob.getChannelData(0)),
    };
  });
  expect(result).toEqual({ default: true, pixel: true, distinct: true, saved: true });
});

test('None removes just the music and keeps speech and picture sounds', async ({ page }) => {
  const heard = await page.evaluate(async () => {
    const { soundtrack } = await import('/src/conductor.js');
    const audio = new AudioBuffer({ length: 12000, sampleRate: 48000 });
    audio.getChannelData(0).fill(0.1);
    const audible = async (props, clips) => {
      const board = { duration: 1, scenes: [{ start: 0, speakAt: 0, props }] };
      const mix = await soundtrack(board, 'cartoon', clips, 'none');
      return mix.getChannelData(0).some((sample) => Math.abs(sample) > 0.001);
    };
    return [await audible([], []), await audible([], [{ audio }]), await audible([{ motion: 'pop' }], [])];
  });
  expect(heard).toEqual([false, true, true]);
});

test('The sample stops on toggle, changing music or leaving the step', async ({ page }) => {
  await page.evaluate(async () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<select id="music"><option>auto</option><option>none</option></select><button id="sample"></button>' +
        '<span id="musicnote"></span><button id="othertrack"></button><input id="musicfile" type="file">',
    );
    // A real buffer source with no connection to the speakers.
    window.AudioContext = class extends OfflineAudioContext {
      constructor() {
        super(2, 1, 48000);
        window.player = this;
      }
      close() {
        this.stopped = true;
        return Promise.resolve();
      }
    };
    const { startMusic } = await import('/src/ui/music.js');
    window.controls = startMusic({ look: () => 'pixel' });
  });
  const sample = page.locator('#sample');
  await sample.click();
  await expect(sample).toHaveText('Stop sample');
  await sample.click();
  await expect(sample).toHaveText('Play sample');
  expect(await page.evaluate(() => window.player.stopped)).toBe(true);
  await sample.click();
  await page.locator('#music').selectOption('none');
  await expect(sample).toBeDisabled();
  expect(await page.evaluate(() => [window.controls.mood, window.player.stopped])).toEqual(['none', true]);
  await page.locator('#music').selectOption('auto');
  await sample.click();
  await page.evaluate(() => window.controls.stop());
  expect(await page.evaluate(() => window.player.stopped)).toBe(true);
  await expect(sample).toHaveText('Play sample');
});
