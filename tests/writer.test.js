import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { cleanAnswer, requestText } from '../src/modules/writer/index.js';

const folder = new URL('./answers/', import.meta.url);
const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

for (const name of fs.readdirSync(folder).sort())
  test(`an AI answer becomes plain sentences: ${name}`, () => {
    const [raw, wanted] = fs.readFileSync(new URL(name, folder), 'utf8').split('\n=====\n');
    assert.equal(oneLine(cleanAnswer(raw)), oneLine(wanted));
  });

test('cleaning keeps words that only look like markup', () => {
  const keep = [
    'In 1969, a man walked on the moon. 3.5 billion years ago, life began.',
    'It costs 5 * 3 dollars. The #1 reason is sleep.',
    'She said: "Go home." He left.',
    'Remember this: water boils at 100 degrees. That is hot.',
    '2024 was a hot year. It broke records.',
  ];
  for (const text of keep) assert.equal(cleanAnswer(text), text);
});

test('each line of an answer stays its own line, so lines without a full stop are not glued together', () => {
  assert.equal(cleanAnswer('1. Cats purr\n2. Dogs bark'), 'Cats purr\nDogs bark');
});

test('a first line that ends in a colon is an introduction, whatever its words are', () => {
  for (const intro of ['Script:', '**Why Cats Purr:**', "Here's one for you:", 'Here is your script:'])
    assert.equal(cleanAnswer(`${intro}\n\nWhy do cats purr? It is a sound.`), 'Why do cats purr? It is a sound.');
  assert.equal(cleanAnswer('Remember this:'), 'Remember this:'); // nothing else is there, so it is not an introduction
});

test('numbers go away when they are bold or an emoji too', () => {
  for (const [one, two] of [
    ['**1.**', '**2.**'],
    ['1\uFE0F\u20E3', '2\uFE0F\u20E3'],
  ])
    assert.equal(cleanAnswer(`${one} Cats purr.\n${two} Dogs bark.`), 'Cats purr.\nDogs bark.');
});

test('a code fence on one line keeps its words', () => {
  assert.equal(cleanAnswer('```Why do cats purr?```'), 'Why do cats purr?');
});

test('stage directions and scene labels are removed', () => {
  assert.equal(
    cleanAnswer('[Scene 1: a cat on a sofa]\nWhy do cats purr?\n(Upbeat music)\n**Scene 2:** A purr is a sound.'),
    'Why do cats purr?\nA purr is a sound.',
  );
});

test('an answer is cut to 4,000 letters at the end of a word', () => {
  const long = cleanAnswer('word '.repeat(2000));
  assert.ok(long.length <= 4000);
  assert.ok(long.endsWith('word'));
  const unspaced = cleanAnswer('Today, ' + '𠀀'.repeat(2200));
  assert.equal(unspaced, 'Today, ' + '𠀀'.repeat(1996));
});

test('the request holds the topic, or the example when the field is empty', () => {
  assert.match(requestText({ topic: '  black holes ' }), /video about: black holes\.\nRules: 8 short sentences,/);
  assert.match(requestText({ topic: ' ' }), /about: why cats purr\./);
});

test('cleaning keeps the joiners that words are spelled with', () => {
  // Sinhala "Sri Lanka", a Hindi half letter, a Malayalam chillu in its older spelling and a Kannada word
  for (const text of ['ශ්\u200Dරී ලංකාව', 'क्\u200Dया यह सच है?', 'അവന്\u200D വന്നു.', 'ರ\u200D್ಯಾಂಕ್'])
    assert.equal(cleanAnswer(text), text);
  assert.equal(cleanAnswer('1. **क्\u200Dया** बिल्ली सोती है? 🐈'), 'क्\u200Dया बिल्ली सोती है?');
});

test('an emoji that is joined from several goes completely', () => {
  for (const emoji of ['👩‍🚀', '👨‍👩‍👧‍👦', '🧑🏽‍💻', '🏃‍♀️', '❤️‍🔥', '🏳️‍🌈'])
    assert.equal(cleanAnswer(`Cats ${emoji} purr.`), 'Cats purr.', emoji);
});
