// The words on the picture: in the right order in every language, at most two lines, always inside the frame.
import assert from 'node:assert/strict';
import test from 'node:test';
import { captionStyle } from '../src/modules/draw/caption-style.js';
import { captions, groupOf } from '../src/modules/draw/captions.js';

const LETTER = 45; // every letter is this wide, so the sums are easy
const measure = (text) => [...text].length * LETTER;
const timed = (line) => line.split(/\s+/).map((text, i) => ({ text, start: i, end: i + 1 }));
const at = (line, second, letter = LETTER) =>
  groupOf({ words: timed(line), local: second + 0.5, measure: (text) => [...text].length * letter });
const rows = (group) => group.lines.map((l) => l.words.map((w) => w.text).join(' '));

test('up to five words at a time, and never one left over', () => {
  for (let n = 1; n <= 40; n++) {
    const line = Array.from({ length: n }, (_, i) => `w${i % 10}`).join(' ');
    const seen = new Set();
    for (let i = 0; i < n; i++) {
      const words = at(line, i).lines.flatMap((l) => l.words);
      assert.ok(words.length <= 5 && (words.length > 1 || n === 1), `${n} words, word ${i}`);
      assert.equal(words.filter((w) => w.hot).length, 1, 'one word is lit');
      words.forEach((w) => seen.add(w.start));
    }
    assert.equal(seen.size, n, 'every word is shown');
  }
});

test('long words never need more than two lines, and no line is wider than 800', () => {
  const line =
    'internationally acknowledged characteristics misunderstanding telecommunications responsibilities '.repeat(3);
  for (let i = 0; i < 18; i++) {
    const { lines, scale } = at(line.trim(), i);
    assert.ok(lines.length <= 2);
    for (const l of lines) assert.ok(l.width * scale <= 800, `${l.width}`);
  }
});
test('three long words can share two lines without stranding the last word', () => {
  const line = 'internationally acknowledged characteristics';
  for (let i = 0; i < 3; i++) {
    const group = at(line, i);
    assert.equal(rows(group).join(' '), line);
    assert.equal(group.lines.length, 2);
    for (const l of group.lines) assert.ok(l.width * group.scale <= 800);
  }
});

test('two lines are about equally long', () => {
  assert.deepEqual(rows(at('neither does the nice car.', 0)), ['neither does', 'the nice car.']);
});

test('a word that is a little too wide gets smaller letters', () => {
  const { lines, scale } = at('Donaudampfschifffahrt', 0);
  assert.equal(lines.length, 1);
  assert.ok(scale < 1 && lines[0].width * scale <= 800);
});

test('one very long word is cut into pieces that are lit one after the other, with no letter lost', () => {
  for (const word of ['x'.repeat(240), '春眠不覚暁処処聞啼鳥夜来風雨声花落知多少'.repeat(4), '👩‍👩‍👧'.repeat(60)]) {
    const spoken = new Map();
    for (let i = 0; i < 1000; i++) {
      const group = groupOf({ words: [{ text: word, start: 0, end: 1 }], local: i / 1000, measure });
      for (const l of group.lines) assert.ok(l.width * group.scale <= 800);
      const hot = group.lines.flatMap((l) => l.words).find((w) => w.hot);
      spoken.set(hot.start, hot.text);
    }
    assert.equal([...spoken.values()].join(''), word);
  }
});

test('Urdu, Arabic and Hebrew run from right to left', () => {
  assert.deepEqual(rows(at('چائے کیوں جگاتی ہے؟', 0, 20)), ['ہے؟ جگاتی کیوں چائے']);
  assert.deepEqual(rows(at('הכלב רץ הביתה', 1, 20)), ['הביתה רץ הכלב']);
  assert.equal(at('چائے کیوں', 0, 20).lines[0].words[1].hot, true, 'the first word is on the right');
});
test('Hindi and English run from left to right', () => {
  assert.deepEqual(rows(at('चाय हमें क्यों जगाती है?', 0, 20)).join(' '), 'चाय हमें क्यों जगाती है?');
});
test('English words inside Urdu keep their own order, and the other way round', () => {
  assert.deepEqual(rows(at('یہ New York ہے', 0, 20)), ['ہے New York یہ']);
  assert.deepEqual(rows(at('یہ iPhone 15 ہے', 0, 20)), ['ہے iPhone 15 یہ']);
  assert.deepEqual(rows(at('Say صباح الخير now', 0, 20)), ['Say الخير صباح now']);
});
test('a mark at the end of a word follows the language around it', () => {
  const words = at('یہ Hello, world. ہے', 0, 20).lines[0].words;
  assert.deepEqual(
    words.map((w) => [w.text, w.rtl]),
    [
      ['ہے', true],
      ['Hello,', false],
      ['world.', true],
      ['یہ', true],
    ],
  );
});
test('after the last word the last group stays', () => {
  assert.deepEqual(rows(at('one two three', 99)), ['one two three']);
});

test('caption bounds follow the placement and report word extents', () => {
  const style = { font: 'Gabarito', capSize: 88, ink: '#111111', cap: '#FFFFFF', capHot: '#FFD84D' };
  const ctx = new Proxy(
    {},
    {
      get: (_, name) =>
        name === 'measureText'
          ? (text) => ({
              width: measure(text),
              actualBoundingBoxLeft: measure(text) / 2,
              actualBoundingBoxRight: measure(text) / 2,
              actualBoundingBoxAscent: 60,
              actualBoundingBoxDescent: 15,
            })
          : () => {},
      set: () => true,
    },
  );
  const inspect = (choice, words = timed('two words')) => {
    const boxes = [];
    captions(ctx, 'toy', style, words, 0.1, choice, (box) => boxes.push(box));
    return boxes;
  };
  const top = inspect(undefined);
  const bottom = inspect(captionStyle({ position: 'bottom' }));
  assert.equal(top.length, 2);
  assert.ok(top.every((b) => b.top < 600 && b.left < b.right && b.top < b.bottom));
  assert.ok(bottom.every((b) => b.top > 1000));
  assert.deepEqual(inspect(undefined, []), []);
});
