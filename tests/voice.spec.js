import { expect } from '@playwright/test';
import { board, choose, test, useVoice } from './directory.js';

// Stands in for the model library. It only reports which model file it was asked for, and then stops.
const LIBRARY = `
  // Like the real ONNX runtime, load an in-memory module inside the worker.
  const moduleUrl = URL.createObjectURL(new Blob(['export default true'], { type: 'text/javascript' }));
  await import(moduleUrl);
  URL.revokeObjectURL(moduleUrl);
  export const LogLevel = {}, env = {}, Tensor = class {};
  export const AutoTokenizer = { from_pretrained: async () => ({}) };
  export const StyleTextToSpeech2Model = {
    from_pretrained: async (name, { dtype, device, model_file_name = 'model' }) => {
      const end = { fp32: '', uint8: '_uint8' }[dtype]; // the real library also knows more, but not q8f16
      await fetch('https://huggingface.co/asked/' + device + '/' + model_file_name + (end ?? ' unknown size ' + dtype));
      throw new Error('stop here');
    },
  };`;

// A slow first startup followed by a failed inference. A fresh worker succeeds on retry.
const SLOW_LIBRARY = `
  export const LogLevel = {}, env = {}, Tensor = class {};
  export const AutoTokenizer = { from_pretrained: async () => () => ({ input_ids: { size: 9 } }) };
  export const StyleTextToSpeech2Model = {
    from_pretrained: async (name, { progress_callback }) => {
      progress_callback({ status: 'progress', file: 'model', loaded: 178e6, total: 178e6 });
      const first = (await (await fetch('https://huggingface.co/asked/started')).text()) === '1';
      const end = performance.now() + (first ? 12000 : 0);
      while (performance.now() < end);
      return async () => {
        await fetch('https://huggingface.co/asked/spoken');
        if (first) throw new Error('simulated inference failure');
        return { waveform: { data: new Float32Array(24000) }, durations: { data: new Array(64).fill(2) } };
      };
    },
  };`;

// Some graphics chips start the voice without an error, and then every number that comes back is broken.
const BROKEN_CHIP = `
  export const LogLevel = {}, env = {}, Tensor = class {};
  export const AutoTokenizer = { from_pretrained: async () => () => ({ input_ids: { size: 9 } }) };
  export const StyleTextToSpeech2Model = {
    from_pretrained: async (name, { device }) => async () => {
      await fetch('https://huggingface.co/asked/' + device);
      const sound = device === 'webgpu' ? NaN : 0.2;
      return { waveform: { data: new Float32Array(24000).fill(sound) }, durations: { data: new Array(64).fill(2) } };
    },
  };`;
const HEALTHY_CHIP = BROKEN_CHIP.replace('NaN', '0.2');

async function filesAsked(page, adapter, { library = LIBRARY, files = 1 } = {}) {
  const asked = [];
  await page.addInitScript((features) => {
    const found = features && { features: new Set(features) };
    Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => found } });
  }, adapter);
  const headers = { 'access-control-allow-origin': '*' };
  await page.route('https://cdn.jsdelivr.net/**', (r) =>
    r.fulfill({ contentType: 'text/javascript', headers, body: library }),
  );
  await page.route('https://huggingface.co/**', (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname.startsWith('/asked/')) asked.push(decodeURIComponent(pathname.slice('/asked/'.length)));
    if (pathname === '/asked/started') return r.fulfill({ headers, body: String(asked.length) });
    return r.fulfill({ headers, body: Buffer.alloc(510 * 256 * 4) }); // the size of a real voice file
  });
  await page.goto(board());
  await expect(page.locator('#voice option')).toHaveCount(5);
  await expect(page.locator('#voice')).toHaveValue('builtin/af_bella'); // the one that fits the style
  await useVoice(page, 'builtin/af_bella');
  const promised = await page.locator('#voicenote').textContent();
  await choose(page, 'Paper');
  await page.locator('#script').fill('Coffee has a fake key.');
  await page.getByRole('button', { name: 'Create video' }).click();
  await expect.poll(() => asked.length).toBeGreaterThanOrEqual(files);
  return { asked, promised };
}

test('without a usable graphics chip, only the 178 MB voice is downloaded', async ({ page }) => {
  const { asked, promised } = await filesAsked(page, null); // the browser has the feature, the computer has no chip for it
  expect(promised).toContain('178 MB');
  expect(asked[0]).toBe('wasm/model_uint8');
});

test('with a good graphics chip, the 86 MB voice is downloaded', async ({ page }) => {
  const { asked, promised } = await filesAsked(page, ['shader-f16']);
  expect(promised).toContain('86 MB');
  expect(asked[0]).toBe('webgpu/model_q8f16');
});

test('a graphics chip that cannot run the small voice gets the other one', async ({ page }) => {
  const { asked, promised } = await filesAsked(page, []);
  expect(promised).toContain('178 MB');
  expect(asked[0]).toBe('wasm/model_uint8');
});

test('a slow computer gets time to start and can retry a failed read without reloading', async ({ page }) => {
  const { asked } = await filesAsked(page, null, { library: SLOW_LIBRARY, files: 2 });
  expect(asked.slice(0, 2)).toEqual(['started', 'spoken']); // started once, not given up on and started again
  await expect(page.locator('#say')).toContainText('The voice did not load');
  await expect(page.locator('#save')).toHaveText('Save video');
  await page.locator('#again').click();
  await page.locator('#make').click();
  await expect(page.locator('#say')).toHaveText('Your reel is ready.');
  expect(asked).toEqual(['started', 'spoken', 'started', 'spoken']);
});

test('a graphics chip that returns only silence hands over to the processor, also on the next visit', async ({
  page,
}) => {
  const { asked } = await filesAsked(page, ['shader-f16'], { library: BROKEN_CHIP, files: 2 });
  await expect(page.locator('#say')).toHaveText('Your reel is ready.');
  expect(asked).toEqual(['webgpu', 'wasm']); // the same line again, now with sound

  await page.goto(board());
  await useVoice(page, 'builtin/af_bella');
  await expect(page.locator('#voicenote')).toContainText('178 MB');
  await page.locator('#script').fill('Coffee has a fake key.');
  await page.getByRole('button', { name: 'Create video' }).click();
  await expect(page.locator('#say')).toHaveText('Your reel is ready.');
  expect(asked).toEqual(['webgpu', 'wasm', 'wasm']);
});

test('a graphics chip that speaks keeps reading', async ({ page }) => {
  const { asked } = await filesAsked(page, ['shader-f16'], { library: HEALTHY_CHIP });
  await expect(page.locator('#say')).toHaveText('Your reel is ready.');
  expect(asked).toEqual(['webgpu']);
});

test('the English-only voice warns for other languages in Latin letters, not only other alphabets', async ({
  page,
}) => {
  await page.goto(board('Cartoon'));
  await page.waitForFunction(() => window.ready);
  await useVoice(page, 'builtin/af_bella');
  const note = page.locator('#voicenote');
  for (const [script, reads] of [
    ['Honey can stay good for thousands of years.', true],
    ['La miel puede durar miles de años.', false],
    ['Les abeilles sèchent le nectar avec leurs ailes.', false],
    ['Der Honig kann tausende Jahre halten, und die Bienen trocknen ihn.', false],
  ]) {
    await page.locator('#script').fill(script);
    if (reads) await expect(note).not.toContainText('English only');
    else await expect(note).toContainText('English only');
  }
});
