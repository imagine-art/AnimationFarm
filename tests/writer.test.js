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

test('times, directions and labels around a line are not read aloud', () => {
  for (const [raw, wanted] of [
    ['[0:00-0:03] Cats purr.\n[0:03 – 0:06] It heals them.', 'Cats purr.\nIt heals them.'],
    ['(0-3s) Cats purr.\n(3-6 seconds): It heals them.', 'Cats purr.\nIt heals them.'],
    ['0:00 - 0:03: Cats purr.\n00:03 It heals them.', 'Cats purr.\nIt heals them.'],
    ['0:00-0:03\nCats purr.\n0:03-0:06\nIt heals them.', 'Cats purr.\nIt heals them.'],
    ['[Upbeat music] Cats purr. [Cut to a cat]\n*(whispers)* It heals (pause) them.', 'Cats purr.\nIt heals them.'],
    ['**[Hook]** Cats purr.\n**[0:03] Narrator:** (laughs) It heals them.', 'Cats purr.\nIt heals them.'],
    ['**Voice-over:** Cats purr.\n**CTA:** Follow for more.', 'Cats purr.\nFollow for more.'],
    ['Scene 1 – The sofa: Cats purr.\nScene 2 [0:03-0:06]: It heals them.', 'Cats purr.\nIt heals them.'],
    ['Visual: a cat\nVoiceover: Cats purr.\nOn-screen text: PURR', 'Cats purr.'],
    ['"Cats purr."\n“It heals them.”', 'Cats purr.\nIt heals them.'],
    ['Sure! Here is a 30-second script.\n\nCats purr.\n\nLet me know if you want a longer one!', 'Cats purr.'],
  ])
    assert.equal(cleanAnswer(raw), wanted, raw);
});

test('words that only look like a time or a direction stay', () => {
  for (const text of [
    '10:30 was the time. 7:15 AM is early.',
    'NASA (the space agency) landed in 1969. It took 4 days (and 6 hours).',
    '(Yes, really.) It took 4 days.',
    '[It] works, he wrote.',
    'He loved sound (music most of all).',
    '"Go home," she said.\nHe left.',
    'Cats purr.\nLet me know in the comments!',
    'Of course cats purr.',
    '9:00-17:00 are the hours of an office.',
  ])
    assert.equal(cleanAnswer(text), text);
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
