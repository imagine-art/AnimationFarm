// All requests, including those from the real SDK, go to a stand-in here.
import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { makeClips, price, planClips, planShots } from '../src/modules/clips/index.js';

const saved = new Map();
Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: {
    getItem: (slot) => saved.get(slot) ?? null,
    setItem: (slot, id) => saved.set(slot, id),
    removeItem: (slot) => saved.delete(slot),
  },
});
beforeEach(() => saved.clear());

const ok = (data) => Response.json({ status: 'success', data });
const shot = (prompt) => ({ prompt, seconds: 4 });
const run = async (shots, plan) => makeClips({ shots, plan: plan ?? (await planClips(shots)), key: 'stand-in' });

test('an invalid or missing price cannot bypass the confirmation', async (t) => {
  for (const base of [undefined, 0, -2, 'oops']) {
    const row = { base, factors: { resolution: { values: { '768P': 5 } } } };
    t.mock.method(globalThis, 'fetch', async () => ok({ 'video/generate': { 'minimax-h3-turbo': row } }));
    await assert.rejects(price({ seconds: [4] }));
    t.mock.restoreAll();
  }
});

test('repeated shots are priced and submitted once, even when they start together', async (t) => {
  const shots = [shot('A red kite'), shot('A red kite')];
  let jobs = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options?.method === 'POST') return ok({ id: `kite-${++jobs}` });
    if (String(url).includes('/status'))
      return ok({ status: 'completed', videos: [{ url: 'https://asset.imagine.art/a.mp4' }] });
    return new Response('video');
  });
  assert.equal((await planClips(shots)).length, 1);
  assert.equal((await run(shots)).length, 2);
  assert.equal(jobs, 1);
});

test('retry after a status or download failure resumes the accepted job without paying again', async (t) => {
  const shots = [shot('The fox runs')];
  let jobs = 0,
    status = 0,
    files = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options?.method === 'POST') return ok({ id: `fox-${++jobs}` });
    if (String(url).includes('/status')) {
      if (++status === 1) return new Response('', { status: 400 });
      return ok({ status: 'completed', videos: [{ url: 'https://asset.imagine.art/b.mp4' }] });
    }
    return ++files === 1 ? new Response('', { status: 503 }) : new Response('video');
  });
  await assert.rejects(run(shots), { code: 'FILM_FAILED' });
  assert.equal((await planClips(shots))[0].job, 'fox-1');
  await assert.rejects(run(shots), { code: 'FILM_FAILED' });
  assert.equal(await (await run(shots))[0].text(), 'video');
  assert.equal(jobs, 1);
});

test('only a provider-confirmed failure clears an accepted job from the quote', async (t) => {
  const shots = [shot('The pigeon lands')];
  let submitted = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options?.method === 'POST') return ok({ id: `pigeon-${++submitted}` });
    if (String(url).endsWith('/pigeon-1/status')) return ok({ status: 'failed' });
    if (String(url).endsWith('/pigeon-2/status'))
      return ok({ status: 'completed', videos: [{ url: 'https://asset.imagine.art/pigeon.mp4' }] });
    return new Response('video');
  });
  const first = await planClips(shots);
  await assert.rejects(run(shots, first), { code: 'FILM_FAILED' });
  assert.equal((await planClips(shots))[0].job, null);
  assert.equal(await (await run(shots))[0].text(), 'video');
  assert.equal(submitted, 2);
});

test('a saved clip inaccessible with this key blocks spending on other clips', async (t) => {
  const shots = [shot('The fox sleeps'), shot('The rabbit wakes')];
  const [existing] = await planClips(shots);
  saved.set(existing.slot, 'original-account');
  let submitted = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options?.method === 'POST') submitted++;
    return new Response('', { status: 404 });
  });
  await assert.rejects(run(shots), { code: 'FILM_NOT_FOUND' });
  assert.equal(submitted, 0);
  assert.equal((await planClips(shots))[0].job, 'original-account');
});

test('paid submissions require a tab that can save their job IDs', async (t) => {
  const shots = [shot('The turtle swims')];
  t.mock.method(sessionStorage, 'setItem', () => {
    throw new Error('Storage is full');
  });
  const send = t.mock.method(globalThis, 'fetch', async () => ok({ id: 'unexpected' }));
  await assert.rejects(run(shots), { code: 'FILM_STORAGE' });
  assert.equal(send.mock.callCount(), 0);
});

test('every shot asks for one action with a consistent lead and no captions', () => {
  const lines = ['A cat is sleeping.', 'It wakes up.'].map((text, i) => ({ text, start: 4 * i, seconds: 4 }));
  for (const { prompt } of planShots({ lines, title: 'A cat is sleeping.', style: 'Anime' })) {
    assert.match(prompt, /same main character/i);
    assert.match(prompt, /one clear action/i);
    assert.match(prompt, /no text/i);
  }
});
