// The names of saved files, for scripts in every language.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fileName } from '../src/modules/save/name.js';

test('an English name keeps its first four words in plain letters', () => {
  assert.equal(fileName('Coffee has a fake key that jams the lock.'), 'animationfarm-coffee-has-a-fake');
  assert.equal(fileName('Don’t panic: it’s 3.5 km!'), 'animationfarm-dont-panic-its-3');
  assert.equal(fileName('Café crème à Paris'), 'animationfarm-cafe-creme-a-paris');
});

test('a script in another alphabet gives its own words to the file', () => {
  const names = {
    'कॉफ़ी कैसे काम करती है': 'कॉफ़ी-कैसे-काम-करती'.normalize('NFC'),
    'Почему твой кофе бодрит': 'почему-твой-кофе-бодрит',
    '10 секретов кофе': '10-секретов-кофе',
    '커피는 왜 잠을 깨울까': '커피는-왜-잠을-깨울까',
    'Smørrebrød is great food': 'smørrebrød-is-great-food',
  };
  for (const [line, words] of Object.entries(names)) assert.equal(fileName(line), 'animationfarm-' + words);
});

test('a script without spaces is cut between words, not taken whole', () => {
  const line = 'コーヒーはなぜ眠気を覚ますのか、その秘密を知っていますか';
  const words = fileName(line).split('-').slice(1);
  assert.equal(words.length, 4);
  assert.ok(line.startsWith(words.join('')), words.join(' '));
});

test('a long name still fits in a file system, and no letter is cut in half', () => {
  const letter = 'क्षि';
  const name = fileName(letter.repeat(100));
  assert.ok(Buffer.byteLength(name + '-storyboard.html') <= 255, `${Buffer.byteLength(name)} bytes`);
  assert.equal(name.replace('animationfarm-', '').replaceAll(letter, ''), '');
  assert.ok(name.length > 'animationfarm-'.length);
});

test('a line without a word, and signs that a file name may not have, stay out of it', () => {
  for (const line of ['', '🎉🎉', '?!…']) assert.equal(fileName(line), 'animationfarm');
  assert.equal(fileName('../a\\b:c*"<d>|'), 'animationfarm-a-b-c-d');
});
