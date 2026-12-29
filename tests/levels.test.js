// The volumes of the music and the sound effects, in a link and in a draft.
import assert from 'node:assert/strict';
import test from 'node:test';
import { isDraft } from '../src/modules/drafts/index.js';
import { fromLink, toLink } from '../src/modules/share/index.js';

const REEL = { script: 'Coffee wakes you up.', look: 'paper', swaps: [] };
async function pack(value) {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return `#r=${Buffer.from(await new Response(stream).arrayBuffer()).toString('base64url')}`;
}

test('a link brings back every volume', async () => {
  for (const levels of [
    { music: 'quiet' },
    { music: 'loud' },
    { effects: 'off' },
    { effects: 'quiet' },
    { music: 'loud', effects: 'loud' },
  ])
    assert.deepEqual(await fromLink(await toLink({ ...REEL, levels })), { ...REEL, levels });
});

test('a link with the normal volumes is the same as before', async () => {
  const before = await pack({ v: 1, t: REEL.script, l: REEL.look, s: [] });
  assert.equal(await toLink({ ...REEL, levels: {} }), before);
  assert.equal(await toLink({ ...REEL, levels: undefined }), before);
});

test('a link with a volume that does not exist gives nothing', async () => {
  const link = (n) => pack({ v: 1, t: REEL.script, l: REEL.look, s: [], n });
  assert.ok(await fromLink(await link({ music: 'quiet' })));
  for (const bad of [
    null,
    'loud',
    5,
    ['loud'],
    { music: 'off' }, // that is the mood 'none'
    { music: 9 },
    { music: ['loud'] },
    { music: 'toString' },
    { voice: 'off' },
    { constructor: 'loud' },
    { toString: 'loud' },
  ])
    assert.equal(await fromLink(await link(bad)), null, JSON.stringify(bad));
});

test('a draft keeps the volumes, an older draft needs none, and a damaged one is refused', () => {
  const draft = { version: 1, script: 'Hi.', look: 'paper', from: null, mood: 'auto', swaps: [], endLine: true };
  assert.equal(isDraft(draft), true);
  assert.equal(isDraft({ ...draft, levels: {} }), true);
  assert.equal(isDraft({ ...draft, levels: { music: 'quiet', effects: 'off' } }), true);
  for (const levels of [null, 'loud', 2, ['loud'], { music: 2 }, { music: 'VERY LOUD' }])
    assert.equal(isDraft({ ...draft, levels }), false, JSON.stringify(levels));
});
