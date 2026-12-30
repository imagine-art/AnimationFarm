import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { timeLines } from '../src/modules/timing/index.js';
import { unknownWords, wordsIn } from '../src/modules/voice/guesses.js';
import { keepSayings, respell, sayings, wordTimes } from '../src/modules/voice/sayings.js';

const say = (line, ...pairs) =>
  respell(
    line,
    pairs.map(([word, say]) => ({ word, say })),
  );
// What a voice answers when it reads each word for half a second.
const times = (text) => text.split(/\s+/).map((word, i) => ({ text: word, start: i / 2, end: i / 2 + 0.5 }));

test('the voice reads the new spelling, with the signs around the word', () => {
  assert.equal(say('Ask Nguyen, "nguyen" or Nguyen’s son.', ['Nguyen', 'win']).text, 'Ask win, "win" or win’s son.');
  assert.equal(say('Nothing to change.', ['Nguyen', 'win']).groups, undefined);
  assert.deepEqual(say('Hello  there.'), { text: 'Hello  there.' });
});

test('only whole words change', () => {
  assert.equal(say('The cat sat in a category.', ['cat', 'dog']).text, 'The dog sat in a category.');
  assert.equal(say('Émile and mile.', ['mile', 'kilometre']).text, 'Émile and kilometre.');
  assert.equal(say('SQL2 is not SQL.', ['SQL', 'sequel']).text, 'SQL2 is not sequel.');
});

test('an acronym does not change the small word with the same letters', () => {
  assert.equal(say('Tell us about the US.', ['US', 'you ess']).text, 'Tell us about the you ess.');
});

test('signs in a word are only signs, and both apostrophes are the same', () => {
  assert.equal(say('C++ beats C.', ['C++', 'see plus plus']).text, 'see plus plus beats C.');
  assert.equal(say('Siobhán O’Neill', ["O'Neill", 'oh neel']).text, 'Siobhán oh neel');
  assert.equal(say('It costs that.', ['that', '$& $1']).text, 'It costs $& $1.');
});

test('the longest entry wins, and a replacement is not replaced again', () => {
  const pairs = [
    ['York', 'yolk'],
    ['New York', 'noo yawk'],
    ['yawk', 'wrong'],
  ];
  assert.equal(say('New York, then York.', ...pairs).text, 'noo yawk, then yolk.');
});

test('languages without spaces work too', () => {
  assert.equal(say('私は東京に住む。', ['東京', 'とうきょう']).text, '私はとうきょうに住む。');
});

test('captions keep their words and follow the voice when the number of words changes', () => {
  for (const [line, pair] of [
    ['We love SQL a lot.', ['SQL', 'ess queue ell']],
    ['Fly to New York City now.', ['New York City', 'gotham']],
    ['Meet Nguyen today.', ['Nguyen', 'win']],
  ]) {
    const { text, groups } = say(line, pair);
    const words = wordTimes(times(text), groups);
    assert.deepEqual(
      words.map((w) => w.text),
      line.split(' '),
    );
    assert.equal(words.at(-1).end, times(text).at(-1).end);
    words.forEach((w, i) => assert.ok(w.end > w.start && (!i || Math.abs(w.start - words[i - 1].end) < 1e-9)));
  }
  const { text, groups } = say('We love SQL a lot.', ['SQL', 'ess queue ell']);
  assert.deepEqual(wordTimes(times(text), groups)[2], { text: 'SQL', start: 1, end: 2.5 });
  const clip = { audio: { duration: 3.5 }, words: wordTimes(times(text), groups) };
  const [scene] = timeLines({ lines: ['We love SQL a lot.'], clips: [clip] }).scenes;
  assert.deepEqual(
    scene.words.map((w) => [w.text, Math.round((w.start - 0.15) * 100) / 100]),
    [
      ['We', 0],
      ['love', 0.5],
      ['SQL', 1],
      ['a', 2.5],
      ['lot.', 3],
    ],
  );
});

test('without usable times from the voice, the reel estimates them', () => {
  const { groups } = say('Meet Nguyen.', ['Nguyen', 'win']);
  assert.deepEqual(wordTimes([], groups), []);
  assert.deepEqual(wordTimes(times('one two three'), groups), []);
});

test('the browser remembers a tidy list and survives a broken one', (t) => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };
  t.after(() => delete globalThis.localStorage);
  assert.deepEqual(sayings(), []);
  keepSayings([
    { word: ' Nguyen ', say: 'new yen' },
    { word: 'Nguyen', say: 'win' },
    { word: 'half', say: '' },
    { word: '...', say: 'dots' },
    { word: 'x'.repeat(61), say: 'long' },
    null,
  ]);
  assert.deepEqual(sayings(), [{ word: 'Nguyen', say: 'win' }]);
  keepSayings(Array.from({ length: 150 }, (_, i) => ({ word: `w${i}`, say: 'x' })));
  assert.equal(sayings().length, 100);
  for (const broken of ['{', '{}', '[1,"a"]']) {
    store.set('pedia.sayings', broken);
    assert.deepEqual(sayings(), []);
  }
  globalThis.localStorage.setItem = () => {
    throw new Error('full');
  };
  assert.equal(keepSayings([{ word: 'a', say: 'b' }]), null);
  assert.deepEqual(sayings(), [{ word: 'a', say: 'b' }], 'they still count until the page closes');
});

test('words that the built-in voice has to guess are found in its own dictionary', () => {
  const file = new URL('../node_modules/@met4citizen/headtts/dictionaries/en-us.txt', import.meta.url);
  const dictionary = wordsIn(fs.readFileSync(file, 'utf8'));
  const found = (text) => unknownWords(text, dictionary);
  assert.deepEqual(found("Coffee has a fake key. It doesn't jam the lock's door."), []);
  assert.deepEqual(found('Kubernetes and Saoirse. KUBERNETES again, and 42 cafés.'), ['Kubernetes', 'Saoirse']);
  assert.deepEqual(found('یہ اچھی ہے'), []);
});
