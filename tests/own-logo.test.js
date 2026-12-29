// Where the person's own logo stands and how large it is. No browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { isDraft } from '../src/modules/drafts/index.js';
import { LOGO_CHOICES, logoBox } from '../src/modules/draw/logo.js';
import { openLogo } from '../src/modules/pictures/own.js';

const SHAPES = [
  [768, 768],
  [768, 200],
  [200, 768],
  [768, 1],
  [1, 768],
  [16, 16],
];
const CAPTIONS = [undefined, false, true, { position: 'top' }, { position: 'bottom' }];
const every = (check) => {
  for (const [width, height] of SHAPES)
    for (const position of LOGO_CHOICES.position)
      for (const size of LOGO_CHOICES.size)
        for (const captions of CAPTIONS) {
          const box = logoBox({ width, height }, { position, size }, captions);
          check(box, { width, height, position, size, captions }, JSON.stringify({ width, height, position, size }));
        }
};

test('a logo of any shape stays where phone apps have no buttons, on whole pixels', () => {
  every(({ x, y, width, height }, { position }, name) => {
    assert.ok([x, y, width, height].every(Number.isInteger), name);
    assert.ok(width >= 1 && height >= 1, name);
    if (position.endsWith('left')) assert.equal(x, 60, name);
    else assert.equal(x + width, 960, name);
    assert.ok(x >= 60 && x + width <= 960, name);
    assert.ok(y >= 56 && y + height <= 1902, name);
  });
});

test('it leaves the captions and the closing line alone', () => {
  every(({ y, height }, { position, captions }, name) => {
    if (position.startsWith('top')) assert.ok(y + height + 12 < 200, name);
    else if (captions?.position === 'bottom') assert.ok(y - 12 >= 1800, name);
    else assert.ok(y - 12 > 1602, name);
  });
});

test('it keeps its shape, and each size is larger than the one before', () => {
  const box = (size, shape = { width: 600, height: 300 }) => logoBox(shape, { position: 'top-left', size });
  for (const size of LOGO_CHOICES.size) assert.ok(Math.abs(box(size).width / box(size).height - 2) < 0.03, size);
  for (const shape of [undefined, { width: 768, height: 90 }, { width: 90, height: 768 }]) {
    const [small, normal, large] = ['small', 'normal', 'large'].map((size) => box(size, shape));
    assert.ok(small.width < normal.width && normal.width < large.width);
    assert.ok(small.height < normal.height && normal.height < large.height);
  }
});

test('a small logo grows to the same size as a sharp one', () => {
  const choice = { position: 'bottom-right', size: 'large' };
  assert.deepEqual(logoBox({ width: 16, height: 16 }, choice), logoBox({ width: 768, height: 768 }, choice));
});

test('a file over 25 MB is refused before it is opened', async () => {
  await assert.rejects(openLogo({ size: 25 * 1024 * 1024 + 1 }), { code: 'PICTURE_TOO_BIG' });
});

test('a draft says only that there was a logo', () => {
  const draft = { version: 1, script: 'Hi.', look: 'paper', from: null, mood: 'auto', swaps: [], endLine: true };
  for (const logo of [undefined, true, false]) assert.equal(isDraft({ ...draft, logo }), true);
  for (const logo of ['shop.png', {}, 1, null]) assert.equal(isDraft({ ...draft, logo }), false);
});
