import assert from 'node:assert/strict';
import test from 'node:test';
import { isDraft } from '../src/modules/drafts/index.js';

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