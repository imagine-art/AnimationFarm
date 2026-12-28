// Check the files that would go on GitHub Pages. The rest of the suite tests the full local app.
import { expect } from '@playwright/test';
import { board, choose, copies, idea, test, useVoice } from './directory.js';
import { engineHosts } from '../scripts/engine-hosts.mjs';

let server;
const origin = 'http://127.0.0.1:41739';
test.describe.configure({ mode: 'default' }); // both tests use the same preview port
test.beforeAll(async () => {
  const { preview } = await import('vite');
  server = await preview({
    mode: 'pages',
    build: { outDir: 'pages' },
    preview: { host: '127.0.0.1', port: 41739, strictPort: true },
  });
});
test.afterAll(async () => server?.close());

async function checkWidths(page, screen) {
  for (const width of [320, 360, 390, 768, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 840 });
    const outside = await page.evaluate(() => {
      const elements = document.querySelectorAll('button, a, select, textarea, input:not([hidden])');
      return Array.from(elements)
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return box.width && (box.left < -1 || box.right > innerWidth + 1);
        })
        .map((el) => el.id || el.textContent);
    });
    expect(outside, `${screen} at ${width}`).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, `${screen} at ${width}`).toBeLessThanOrEqual(0);
  }
}

test('the public site makes, saves and remixes reels without an account or a voice download', async ({
  page,
  context,
  request,
}) => {
  const issues = [];
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') issues.push(message.text());
  });
  await context.route(/^https?:/, (route) => {
    const url = new URL(route.request().url());
    if (url.host === 'www.instagram.com') return route.fallback();
    if (/\/listen[^/]*\.js$/.test(url.pathname)) return route.fallback(); // hearing a recording is in listen.spec.js
    if (url.origin === origin && !/^\/(local\/|headtts\/|cores-worker\.js)/.test(url.pathname)) return route.continue();
    issues.push(url.href);
    return route.abort();
  });
  await page.addInitScript(() => {
    if (location.protocol === 'about:') return;
    navigator.clipboard.writeText = async (text) => (window.copied = text);
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(origin + board());
  await page.waitForFunction(() => window.ready);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  const rules = policy.split(';').map((line) => line.trim());
  expect(rules).toContain(["connect-src 'self' blob: data:", ...engineHosts()].join(' '));
  expect(rules).toContain(
    "script-src 'self' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2",
  );
  await copies(page, 'Toy');
  await expect(page.locator('#voice option')).toHaveText([
    'No voice, music only',
    'Bella',
    'Fenrir',
    'Emma, British',
    'Use my own audio',
  ]);
  await checkWidths(page, 'the board');
  // Another place to make it: the page sets it up, with the words and the style.
  await idea(page).fill('Why does coffee wake you up?');
  await expect(page.getByRole('radio', { name: 'Online' })).toBeChecked();
  await page.getByRole('radio', { name: 'Both' }).check();
  await button('Set it up on my computer').click();
  const command = page.locator('#command');
  await page.getByRole('radio', { name: 'Windows' }).check();
  await expect(command).toHaveText(`irm ${origin}/install.ps1 | iex`);
  await expect(page.locator('#setup-does')).toContainText('choose Pin to taskbar');
  await page.getByRole('radio', { name: 'Mac' }).check();
  await expect(command).toHaveText(`curl -fsSL ${origin}/install.sh | sh`);
  await button('Copy the command').click();
  expect(await page.evaluate(() => window.copied)).toBe(`curl -fsSL ${origin}/install.sh | sh`);
  for (const file of ['install.sh', 'install.ps1']) expect((await request.get(`${origin}/${file}`)).ok()).toBe(true);
  await page.getByText('Without a command').click();
  const download = page.locator('#download');
  await expect(download).toBeVisible();
  await expect(download).toHaveAttribute('href', './AnimationFarm-local.zip');
  const zip = await request.head(await download.evaluate((a) => a.href));
  expect(zip.ok()).toBe(true);
  expect(zip.headers()['content-type']).toContain('zip');
  await checkWidths(page, 'the download');
  await page.keyboard.press('Escape');

  const words = 'Coffee wakes you up.';
  await choose(page, 'Stickman');
  await useVoice(page, '');
  await page.getByRole('radio', { name: 'Online' }).check();
  await button('Create video').click();
  await expect(button('Continue with OpenRouter')).toBeVisible();
  await page.getByText('Use another AI chat').click();
  await button('Copy the request').click();
  await expect.poll(() => page.evaluate(() => window.copied)).toContain('about: Why does coffee wake you up');
  await checkWidths(page, 'the writer');
  await page.getByLabel('Paste the answer here').fill(words);
  await button('Create video with this script').click();
  await expect(button('Save video')).toBeVisible();
  await checkWidths(page, 'the reel');
  const file = page.waitForEvent('download');
  await button('Save video').click();
  expect((await file).suggestedFilename()).toMatch(/^animationfarm-.*\.(mp4|webm)$/);
  await button('Copy a link to this reel').click();
  await expect(button('Link copied')).toBeVisible();
  const link = await page.evaluate(() => window.copied);
  expect(link.startsWith(origin + '/editor.html?category=')).toBe(true);
  expect(link).toMatch(/\?category=ct_\w+#r=/);
  await page.goto('about:blank');
  await page.goto(link);
  await button('Make your own').click();
  await expect(idea(page)).toHaveValue(words);
  await copies(page, 'Stickman');
  await page.locator('#ownfile').setInputFiles('tests/audio/spoken.mp3');
  await expect(page.locator('#voice')).toHaveValue('own');
  await button('Create video').click();
  await expect(button('Save video')).toBeVisible();
  expect(issues).toEqual([]);
});

test('a free voice loads only on request and reuses its files on the next visit', async ({ page, context }) => {
  const unexpected = [];
  const loaded = [];
  const headers = { 'access-control-allow-origin': '*' };
  const voice = 'https://huggingface.co/met4citizen/Kokoro-82M-v1.0-ONNX-HeadTTS/resolve/main/voices/af_bella.bin';
  const library = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
  // Run the production worker and dictionary. Stand in for inference with one second of silence.
  const runtime = `
    export const LogLevel = {}, env = {}, Tensor = class {};
    export const AutoTokenizer = { from_pretrained: async () => () => ({ input_ids: { size: 9 } }) };
    export const StyleTextToSpeech2Model = {
      from_pretrained: async () => async () => ({
        waveform: { data: new Float32Array(24000) },
        durations: { data: new Array(64).fill(2) },
      }),
    };
  `;
  await context.route(/^https?:/, (route) => {
    const url = route.request().url();
    if (url.startsWith('https://www.instagram.com/')) return route.fallback();
    if (url.startsWith(origin + '/') && !url.startsWith(origin + '/local/')) return route.continue();
    if (url === library) return route.fulfill({ headers, contentType: 'text/javascript', body: runtime });
    if (url === voice) {
      loaded.push(url);
      return route.fulfill({ headers, body: Buffer.alloc(510 * 256 * 4) });
    }
    unexpected.push(url);
    return route.abort();
  });
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const visit of [1, 2, 3]) {
    await page.goto(origin + board());
    await page.waitForFunction(() => window.ready);
    await useVoice(page, 'builtin/af_bella');
    await expect(page.locator('#voicenote')).toContainText(visit === 1 ? '178 MB' : 'saved in this browser');
    // The main screen never uses these words. The list is a rule in the product plan.
    expect(await page.locator('main').innerText()).not.toMatch(/\b(API|model|CPU|WebGPU|codec|render|token)s?\b/i);
    expect(loaded).toHaveLength(visit === 1 ? 0 : 1);
    await choose(page, 'Paper');
    await page.locator('#script').fill('Hello.');
    await page.locator('#make').click();
    await expect(page.locator('#say')).toHaveText('Your reel is ready.');
    expect(loaded).toEqual([voice]);
    expect(unexpected).toEqual([]);
    // Stand in for the cache entry created by Transformers.js after it loads the large model.
    if (visit === 1)
      await page.evaluate(async () => {
        const cache = await caches.open('transformers-cache');
        const root = 'https://huggingface.co/met4citizen/Kokoro-82M-v1.0-ONNX-HeadTTS/resolve/main/onnx/';
        await cache.put(root + 'model_uint8.onnx', new Response('mock'));
      });
    // On the last visit only the voice cached by v0.4.1 is available.
    if (visit === 2)
      await page.evaluate(async (url) => {
        const current = await caches.open('animationfarm-voices');
        const previous = await caches.open('animationreelfarm-voices');
        await previous.put(url, await current.match(url));
        await caches.delete('animationfarm-voices');
      }, voice);
  }
});

test('opening an idea on the desktop carries the mode, words, look and music to the chosen port', async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto(origin + board('Paper'));
  await page.waitForFunction(() => window.ready);
  await idea(page).fill('Why do cats purr?');
  // Both switches live on the export step. They keep their position while the words are changed.
  for (const id of ['#captions', '#endline']) await page.locator(id).evaluate((box) => box.click());
  for (const [web, desktop, voice] of [
    ['My computer', 'Only this computer', ''],
    ['Both', 'With online tools', 'builtin/am_fenrir'],
  ]) {
    await useVoice(page, voice);
    await page.locator('#music').selectOption('none');
    await expect(page.locator('#plan')).not.toContainText('music');
    await page.getByRole('radio', { name: web }).check();
    await page.locator('#make').click();
    // The previous link stays visible while the closed dialog fades out.
    await expect(page.locator('#desktop[open]')).toBeVisible();
    if (web === 'My computer') {
      await page.getByText('Does the app address show a different port?').click();
      await page.locator('#app-port').selectOption('4322');
    }
    const link = new URL(await page.locator('#open-there').getAttribute('href'));
    expect(link.origin).toBe('http://localhost:4322');
    expect(link.searchParams.get('mode')).toBe(await page.locator('#where input:checked').inputValue());
    expect(link.searchParams.get('voice')).toBe(voice);
    expect(link.hash).toMatch(/^#m=/);
    const app = await context.newPage();
    await app.goto(new URL(link.pathname + link.search + link.hash, baseURL).href);
    await app.waitForFunction(() => window.ready);
    await expect(app.getByRole('radio', { name: desktop })).toBeChecked();
    await copies(app, 'Paper');
    await expect(idea(app)).toHaveValue('Why do cats purr?');
    await expect(app.locator('#music')).toHaveValue('none');
    await expect(app.locator('#voice')).toHaveValue(voice);
    await expect(app.locator('#captions')).not.toBeChecked();
    await expect(app.locator('#endline')).not.toBeChecked();
    await app.reload();
    await app.waitForFunction(() => window.ready);
    await expect(app.getByRole('radio', { name: desktop })).toBeChecked();
    await expect(app.locator('#voice')).toHaveValue(voice);
    await expect(app.locator('#music')).toHaveValue('none');
    await expect(app.locator('#captions')).not.toBeChecked();
    await expect(app.locator('#endline')).not.toBeChecked();
    await app.close();
    await page.keyboard.press('Escape');
  }
});
