import assert from 'node:assert/strict';
import test from 'node:test';
import { fromLink, toLink } from '../src/modules/share/index.js';

const REEL = {
  script: 'Why does coffee wake you up? چائے کیوں؟ It costs 3.5 dollars.',
  look: 'clay',
  swaps: [
    [0, 1, 'mug'],
    [2, 0, 'coin'],
  ],
};
// Packs any value the way a link does, so a test can make links the page would never make.
async function pack(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return `#r=${Buffer.from(await new Response(stream).arrayBuffer()).toString('base64url')}`;
}

test('a link brings back the same words, look and swapped pictures', async () => {
  const link = await toLink(REEL);
  assert.match(link, /^#r=[A-Za-z0-9_-]+$/);
  assert.deepEqual(await fromLink(link), REEL);
});

test('the format is the one in the documents, so old links keep working', async () => {
  const link = await pack({ v: 1, t: 'The dog ran home.', l: 'toy', s: [[0, 0, 'cat']] });
  assert.deepEqual(await fromLink(link), { script: 'The dog ran home.', look: 'toy', swaps: [[0, 0, 'cat']] });
  assert.equal(await toLink({ ...REEL, mood: 'auto' }), await toLink(REEL));
});

test('remix links preserve the selected track, including no music', async () => {
  for (const mood of ['curious', 'calm', 'quest', 'none']) {
    const reel = { ...REEL, mood };
    assert.deepEqual(await fromLink(await toLink(reel)), reel);
  }
});

test('cut, random and empty links give nothing', async () => {
  const link = await toLink(REEL);
  for (const bad of [
    '',
    '#',
    '#r=',
    '#r=AAAA',
    '#r=%%%',
    '#x=1',
    link.slice(0, -9),
    `${link}zzzz`,
    link.replace('#r=', '#q='),
  ])
    assert.equal(await fromLink(bad), null, bad);
});

test('a link that unpacks to more than 20,000 characters gives nothing', async () => {
  assert.equal(await fromLink(await pack({ v: 1, t: 'a'.repeat(21_000), l: 'toy', s: [] })), null);
  const large = await pack(' '.repeat(60_000_000));
  const started = performance.now();
  assert.equal(await fromLink(large), null);
  assert.ok(performance.now() - started < 3000, 'unpacking stops early');
});

test('a link keeps the caption choices, and has nothing extra without them', async () => {
  const reel = { ...REEL, mood: 'calm', captions: { position: 'bottom', background: 'dark' } };
  assert.deepEqual(await fromLink(await toLink(reel)), reel);
  assert.equal(await toLink({ ...REEL, captions: undefined }), await toLink(REEL));
});

test('hiding captions keeps the style field readable by older editors', async () => {
  const off = { ...REEL, captions: false };
  const link = await toLink(off);
  assert.equal(link, await pack({ v: 1, t: REEL.script, l: REEL.look, s: REEL.swaps, h: true }));
  assert.deepEqual(await fromLink(link), off);
});

test('a link keeps the closing line off, and older links leave it on', async () => {
  const link = await toLink({ ...REEL, endLine: false });
  assert.deepEqual(await fromLink(link), { ...REEL, endLine: false });
  assert.equal(await toLink({ ...REEL, endLine: true }), await toLink(REEL));
  assert.equal(await fromLink(await pack({ v: 1, t: 'Hi.', l: 'toy', s: [], e: 'no' })), null);
});

test('a link with the wrong shape gives nothing', async () => {
  const good = { v: 1, t: 'Hello there.', l: 'toy', s: [] };
  assert.ok(await fromLink(await pack(good)));
  const wrong = [
    null,
    [],
    'text',
    { ...good, v: 2 },
    { ...good, t: 5 },
    { ...good, t: '   ' },
    { ...good, l: ['toy'] },
    { ...good, l: 'to y' },
    { ...good, m: ['calm'] },
    { ...good, m: null },
    { ...good, m: 'unknown' },
    { ...good, c: null },
    { ...good, c: false },
    { ...good, h: 'true' },
    { ...good, h: true, c: { size: 'large' } },
    { ...good, c: 'large' },
    { ...good, c: ['large'] },
    { ...good, c: { size: 2 } },
    { ...good, c: { size: '<b>' } },
    { ...good, c: { a: 'b', c: 'd', e: 'f', g: 'h', i: 'j', k: 'l', m: 'n' } },
    { ...good, s: 'x' },
    { ...good, s: [[0, 0]] },
    { ...good, s: [[-1, 0, 'cat']] },
    { ...good, s: [[0.5, 0, 'cat']] },
    { ...good, s: [[40, 0, 'cat']] },
    { ...good, s: [[0, 2, 'cat']] },
    { ...good, s: [[0, 0, '<b>']] },
    { ...good, s: Array.from({ length: 81 }, () => [0, 0, 'cat']) },
  ];
  for (const value of wrong) assert.equal(await fromLink(await pack(value)), null, JSON.stringify(value)?.slice(0, 60));
});

test('words that look like code come back as the same plain words', async () => {
  const script = '<img src=x onerror=alert(1)> Buy now.';
  assert.equal((await fromLink(await toLink({ script, look: 'toy', swaps: [] }))).script, script);
});

test('only the second picture can be removed by a remix', async () => {
  const reel = { ...REEL, swaps: [[0, 1, null]] };
  assert.deepEqual(await fromLink(await toLink(reel)), reel);
  assert.equal(await fromLink(await toLink({ ...reel, swaps: [[0, 0, null]] })), null);
});

test('the scene cuts in a link are optional and must be known', async () => {
  const current = { ...REEL, cuts: 2 };
  assert.deepEqual(await fromLink(await toLink(current)), current);
  assert.equal(await fromLink(await toLink({ ...REEL, cuts: 3 })), null);
});

test('a link to a long script full of quotes and line breaks still opens', async () => {
  for (const line of ['"a"\n', '"\n', '\n"😀" ']) {
    const script = line.repeat(12_000 / line.length);
    const reel = await fromLink(await toLink({ ...REEL, script }));
    assert.ok(reel, JSON.stringify(line));
    assert.ok(script.startsWith(reel.script) && reel.script.length >= 4000); // a reel uses 4,000 letters at most
    assert.deepEqual(reel.swaps, REEL.swaps);
  }
});
