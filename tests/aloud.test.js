// "1976" is four letters on the screen and three words in the ear. Made-up sound, plain numbers, no browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { aloud } from '../src/modules/timing/aloud.js';
import { timeLines } from '../src/modules/timing/index.js';
import { cutRecording } from '../src/modules/voice/own-audio.js';

test('numbers are written the way a voice says them', () => {
  const said = {
    1976: 'nineteen seventy six',
    1905: 'nineteen oh five',
    1900: 'nineteen hundred',
    2005: 'two thousand five',
    2018: 'twenty eighteen',
    0: 'zero',
    '007': 'zero zero seven',
    '1,300.': 'one thousand three hundred.',
    3.14: 'three point one four',
    '$1,000,000': 'one million dollars',
    '7%': 'seven percent',
    '10:45': 'ten forty five',
    '36 km/h': 'thirty six kilometres per hour',
    '१९७६': 'nineteen seventy six',
  };
  for (const [text, words] of Object.entries(said)) assert.equal(aloud(text), words);
  for (const zero of [0x0660, 0x06f0, 0x0966])
    assert.equal(aloud(String.fromCharCode(zero + 4, zero + 2)), 'forty two');
  assert.equal(aloud('4'.repeat(16)), Array(16).fill('four').join(' '));
});

test('text without numbers stays as it is', () => {
  for (const text of ['The dog ran home.', 'кофе', '$', '%', '']) assert.equal(aloud(text), text);
});

const length = ({ start, end }) => end - start;

test('a voice without word times stays longer on a number than on a word of the same size', () => {
  const lines = ['It began in 1976 with them.'];
  const { words } = timeLines({ lines, clips: [{ audio: { duration: 4 }, words: [] }] }).scenes[0];
  assert.deepEqual(
    words.map((w) => w.text),
    ['It', 'began', 'in', '1976', 'with', 'them.'],
  );
  assert.ok(length(words[3]) > 2 * length(words[4]), `${length(words[3])} and ${length(words[4])}`);
  assert.ok(Math.abs(words.at(-1).end - 4.15) < 1e-9, 'the captions still fill the clip');
});

test('without a voice a number is as quick to read as it looks', () => {
  const { words } = timeLines({ lines: ['It began in 1976 with them.'] }).scenes[0];
  assert.ok(Math.abs(length(words[3]) - length(words[4])) < 1e-9);
});

const RATE = 8000;
const tone = (seconds) =>
  Float32Array.from({ length: seconds * RATE }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 200 * i) / RATE));

test('in a recording the words after a number wait for it', () => {
  const lines = ['Light travels 299,792,458 metres every second.'];
  const [{ words }] = cutRecording({ samples: tone(8), rate: RATE, lines, aloud });
  assert.equal(words[2].text, '299,792,458');
  assert.ok(length(words[2]) > 4, `the number has ${length(words[2])} of 8 seconds`);
  for (const [i, w] of words.entries()) assert.ok(w.end > w.start && w.start >= (words[i - 1]?.end ?? 0) - 1e-9);
});

test('a line with a long number gets its share of a recording without pauses', () => {
  const lines = ['It cost $1,777,777.', 'Nobody ever paid.'];
  const spoken = lines.map((line) => aloud(line).length);
  const [first] = cutRecording({ samples: tone(8), rate: RATE, lines, aloud });
  const wanted = (8 * spoken[0]) / (spoken[0] + spoken[1]);
  assert.ok(Math.abs(first.to / RATE - wanted) < 0.05, `${first.to / RATE} is not near ${wanted}`);
  assert.ok(first.to / RATE > 6);
});
