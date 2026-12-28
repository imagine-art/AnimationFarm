// Captions that follow the words heard in the person's own recording. Made-up words and times, no browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { byWords } from '../src/modules/voice/heard.js';

const RATE = 8000;
const THREE = ['The cat sleeps all day.', 'The dog runs home.', 'The bird sings a long song.'];
// What cutRecording found: talking from 0.4 to 7 seconds. Only its first and last cut count here.
const GUESSED = [{ from: 0.4 * RATE, to: 3 * RATE }, { to: 5 * RATE }, { to: 7 * RATE }];
// heard('The 0.5 0.7, cat 0.7 1') makes the words the model reports: each word, when it starts and when it ends
const heard = (list) =>
  list.split(', ').map((said) => {
    const [text, start, end] = said.split(' ');
    return { text, start: Number(start), end: Number(end) };
  });
const ALL = heard(
  'The 0.5 0.7, cat 0.7 1.0, sleeps 1.0 1.5, all 1.5 1.8, day. 1.8 2.3, ' +
    'The 3.1 3.3, dog 3.3 3.6, runs 3.6 4.0, home. 4.0 4.6, ' +
    'The 5.2 5.4, bird 5.4 5.8, sings 5.8 6.1, a 6.1 6.2, long 6.2 6.5, song. 6.5 6.9',
);
const match = (words, lines = THREE, guessed = GUESSED) =>
  byWords({ guessed, lines, heard: words, rate: RATE, length: 8 * RATE });
const starts = (piece) => piece.words.map((w) => +(w.start + piece.from / RATE).toFixed(3));
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not near ${b}`);

test('every word starts when it was heard, and each line is cut in the pause before the next', () => {
  const pieces = match(ALL);
  assert.equal(pieces.length, 3);
  assert.deepEqual(starts(pieces[0]), [0.5, 0.7, 1.0, 1.5, 1.8]);
  assert.deepEqual(starts(pieces[1]), [3.1, 3.3, 3.6, 4.0]);
  assert.deepEqual(starts(pieces[2]), [5.2, 5.4, 5.8, 6.1, 6.2, 6.5]);
  assert.deepEqual(
    pieces.map((p) => p.words.map((w) => w.text)),
    THREE.map((line) => line.split(' ')),
  );
  assert.equal(pieces[0].from, 0.4 * RATE); // never later than the talking that was found
  near(pieces[1].from / RATE, 2.7, 0.001, 'between day. and The');
  near(pieces[2].from / RATE, 4.9, 0.001, 'between home. and The');
  assert.equal(pieces[0].to, pieces[1].from);
  assert.equal(pieces[2].to, 7 * RATE);
});

test('a misheard word still lines up, and a word that was not heard goes between its neighbours', () => {
  const words = ALL.map((w) => (w.text === 'dog' ? { ...w, text: 'dock' } : w)).filter((w) => w.text !== 'sleeps');
  const [first, second] = match(words);
  assert.equal(starts(second)[1], 3.3); // "dock" is close enough to "dog"
  const [, cat, sleeps, all] = starts(first);
  assert.deepEqual([cat, sleeps, all], [0.7, 1.0, 1.5]); // the gap between "cat" and "all" is where "sleeps" was said
});

test('a recording that stops early gives the lines that were read', () => {
  const pieces = match(ALL.slice(0, 9));
  assert.equal(pieces.length, 2);
  assert.equal(pieces[1].to, 7 * RATE); // what was found after the last word stays with the last line
});

test('too little of the script heard keeps the estimate', () => {
  assert.equal(match(heard('Welcome 0.5 1, to 1 1.2, my 1.2 1.4, channel 1.4 2')), undefined);
  assert.equal(match([]), undefined);
  assert.equal(match(undefined), undefined);
});

test('a language without spaces is matched letter by letter', () => {
  const lines = ['猫整天睡觉。', '狗跑回家。'];
  const words = heard('猫 0.5 0.7, 整天 0.7 1.1, 睡觉 1.1 1.6, 狗 2.4 2.6, 跑回 2.6 3.0, 家 3.0 3.3');
  const pieces = match(words, lines, [{ from: 0.4 * RATE }, { to: 3.5 * RATE }]);
  assert.equal(pieces.length, 2);
  near(pieces[1].from / RATE, 2.0, 0.001, 'between 睡觉 and 狗');
  assert.deepEqual(starts(pieces[1]), [2.4]); // the whole line is one word for the captions
});

test('a number said in words and an emoji get times between the words around them', () => {
  const lines = ['It was 1976 and we danced 🎉 all night.'];
  const words = heard(
    'It 0.5 0.6, was 0.6 0.8, nineteen 0.8 1.2, seventy 1.2 1.6, six 1.6 1.9, ' +
      'and 1.9 2.1, we 2.1 2.3, danced 2.3 2.8, all 3.0 3.2, night. 3.2 3.7',
  );
  const [piece] = match(words, lines, [{ from: 0.4 * RATE, to: 4 * RATE }]);
  const [it, was, year, and, , danced, party, all] = starts(piece);
  assert.deepEqual([it, was, and, danced, all], [0.5, 0.6, 1.9, 2.3, 3.0]);
  assert.ok(year > 0.6 && year < 1.9, `1976 at ${year}`);
  assert.ok(party > danced && party < all, `🎉 at ${party}`);
});

// The pauses in the recording, as pausesIn finds them: before the talking, between the lines, and after the talking.
// Here the talking starts again just when each line is heard to start.
const PAUSES = [
  [0, 0.5],
  [2.4, 3.1],
  [4.7, 5.2],
  [7.0, 8],
];
const later = (words, by) => words.map((w) => ({ ...w, start: w.start + by, end: w.end + by }));

test('words heard late are set right by the pauses in the recording', () => {
  const pieces = byWords({
    guessed: GUESSED,
    lines: THREE,
    heard: later(ALL, 0.4),
    rate: RATE,
    length: 8 * RATE,
    pauses: PAUSES,
  });
  assert.deepEqual(starts(pieces[0]), [0.5, 0.7, 1.0, 1.5, 1.8]);
  assert.deepEqual(starts(pieces[2]), [5.2, 5.4, 5.8, 6.1, 6.2, 6.5]);
});

test('a line ends in the middle of the nearest pause, and the next starts when the talking does', () => {
  const pauses = PAUSES.with(1, [2.4, 3.0]);
  const pieces = byWords({ guessed: GUESSED, lines: THREE, heard: ALL, rate: RATE, length: 8 * RATE, pauses });
  near(pieces[1].from / RATE, 2.7, 0.001, 'the middle of the pause after day.');
  near(pieces[2].from / RATE, 4.95, 0.001, 'the middle of the pause after home.');
  assert.deepEqual(starts(pieces[1]), [3.0, 3.3, 3.6, 4.0]); // "The" was heard at 3.1, the talking starts at 3.0
});

test('a word heard as other words gets their time, not the end of the word before', () => {
  const lines = ['Imagine a key fitting a lock.', 'Caffeine fits the same lock.'];
  const words = heard(
    'Imagine 0 0.3, a 0.3 0.4, key 0.4 0.7, fitting 0.7 1.2, a 1.2 1.3, lock. 1.3 1.6, ' +
      'The 2.0 2.2, theme 2.2 2.5, fits 2.5 2.8, the 2.8 2.9, same 2.9 3.2, lock. 3.2 3.6',
  );
  const pieces = match(words, lines, [{ from: 0 }, { to: 3.8 * RATE }]);
  assert.deepEqual(starts(pieces[1]).slice(0, 2), [2.0, 2.5]); // "Caffeine" was said where "The theme" was heard
  near(pieces[1].from / RATE, 1.8, 0.001, 'between lock. and The');
});

test('a word said to end long after the next one starts, or after the recording, keeps to its place', () => {
  const words = ALL.map((w) => (w.text === 'day.' ? { ...w, end: 6.5 } : w.text === 'song.' ? { ...w, end: 30 } : w));
  const pieces = byWords({
    guessed: GUESSED,
    lines: THREE,
    heard: words,
    rate: RATE,
    length: 8 * RATE,
    pauses: PAUSES,
  });
  near(pieces[1].from / RATE, 2.75, 0.001, 'the middle of the pause after day.');
  assert.deepEqual(starts(pieces[1]), [3.1, 3.3, 3.6, 4.0]);
  assert.ok(pieces[2].to <= 8 * RATE);
});

test('a line whose first word was not heard still starts when the talking does', () => {
  const words = ALL.filter((w, i) => i !== 5); // the second "The"
  const pieces = byWords({
    guessed: GUESSED,
    lines: THREE,
    heard: words,
    rate: RATE,
    length: 8 * RATE,
    pauses: PAUSES,
  });
  near(pieces[1].from / RATE, 2.75, 0.001, 'the middle of the pause after day.');
  assert.deepEqual(starts(pieces[1]).slice(0, 2), [3.1, 3.3]);
});
