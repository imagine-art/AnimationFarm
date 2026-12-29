import assert from 'node:assert/strict';
import test from 'node:test';
import { fresh, isDraft } from '../src/modules/drafts/index.js';

const good = {
  version: 1,
  script: 'Coffee has a fake key.',
  look: 'paper',
  from: null,
  mood: 'auto',
  swaps: [[0, 0, 'rocket']],
  captions: false,
  endLine: true,
};

test('a complete draft passes', () => {
  assert.equal(isDraft(good), true);
});

test('a draft with a missing or empty script is refused', () => {
  assert.equal(isDraft({ ...good, script: '' }), false);
  assert.equal(isDraft({ ...good, script: undefined }), false);
});

test('a draft with an unknown swap shape is refused', () => {
  assert.equal(isDraft({ ...good, swaps: [[0, 'x', 'rocket']] }), false);
  assert.equal(isDraft({ ...good, swaps: 'rocket' }), false);
});

test('a draft with a non-boolean closing credit is refused', () => {
  assert.equal(isDraft({ ...good, endLine: 'yes' }), false);
});

test('a draft with a malformed style choice is refused', () => {
  assert.equal(isDraft({ ...good, from: { kind: 'category', id: 'no' } }), false);
  assert.equal(isDraft({ ...good, from: 'category' }), false);
});

test('a draft from an unknown schema version is refused', () => {
  assert.equal(isDraft({ ...good, version: 2 }), false);
});

test('a draft can say that the words of its own language chose the pictures', () => {
  assert.equal(isDraft({ ...good, words: 2 }), true);
  assert.equal(isDraft({ ...good, words: 3 }), false);
});

test('only known, recent records are restored', () => {
  const now = 1700000000000;
  const ttl = 30 * 24 * 60 * 60 * 1000;
  const record = { version: 1, updatedAt: now - ttl + 1, draft: good };
  assert.ok(fresh(record, now));
  for (const updatedAt of [now - ttl, now + 1, NaN, undefined])
    assert.equal(fresh({ ...record, updatedAt }, now), false);
  assert.equal(fresh({ ...record, version: 2 }, now), false);
  assert.equal(fresh({ ...record, draft: { ...good, script: ' ' } }, now), false);
});

test('only existing picture slots, public names and valid recording lengths belong in a draft', () => {
  for (const swap of [
    [-1, 0, 'dog'],
    [40, 0, 'dog'],
    [0, 0, null],
    [0, 1, 'own-2'],
  ])
    assert.equal(isDraft({ ...good, swaps: [swap] }), false);
  assert.ok(isDraft({ ...good, swaps: [[0, 1, null]] }));
  assert.ok(isDraft({ ...good, look: 'film', recording: [1.5, 3] }));
  for (const recording of [[], [Infinity], [-1], [0], ['2'], [181]])
    assert.equal(isDraft({ ...good, look: 'film', recording }), false);
});
