// Sixty everyday sentences. A picture that a person would not accept counts as wrong, and so does having none,
// except where none is fine. The words `good` were chosen before the planner was changed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { planScenes } from '../src/modules/plan/index.js';
import { formsOf, picturesUsed } from '../src/modules/plan/words.js';

const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const pictures = read('../src/modules/pictures/pictures.json');
const vocabulary = Object.fromEntries(Object.entries(pictures).map(([name, p]) => [name, p.tags]));
const picked = (script) => planScenes({ script, vocabulary }).scenes[0].props.map((p) => p.icon);

export function judge({ text, good, none }) {
  const chosen = picked(text);
  return { text, chosen, right: chosen.length ? chosen.every((name) => good.includes(name)) : none === true };
}

test('at least 48 of 60 sentences get pictures that a person would accept', (t) => {
  const answers = read('./sentences.json').map(judge);
  const wrong = answers.filter((a) => !a.right);
  t.diagnostic(`${answers.length - wrong.length} of ${answers.length} right`);
  for (const { text, chosen } of wrong) t.diagnostic(`${text} => ${chosen.join(', ') || 'nothing'}`);
  assert.ok(answers.length - wrong.length >= 48, `only ${answers.length - wrong.length} right`);
});

test('the two mistakes that started this list are gone', () => {
  assert.doesNotMatch(
    picked('The tired signal is still waiting.').join(),
    /radio|signal|broadcast|antenna|access-point|wifi/,
  );
  assert.doesNotMatch(picked('It is a trick.').join(), /skate/);
});

test('words that only look like a picture word get none, and small wounds get a bandage', () => {
  assert.deepEqual(picked('It sends blood to the rest of the body.'), ['droplets']);
  assert.deepEqual(picked('You need some rest.'), ['bed']);
  assert.deepEqual(picked('It looks smooth.'), []);
  assert.deepEqual(picked('Look at the moon.'), ['moon']);
  assert.deepEqual(picked('Why do paper cuts hurt so much?'), ['bandage']);
  assert.deepEqual(picked('Your fingertips are full of nerves.'), ['hand-finger']);
  assert.deepEqual(picked('She swims every morning.'), ['swimming', 'sunrise']);
});

test('a quote mark or dash at the end of a word does not hide its picture', () => {
  assert.deepEqual(picked("'Coffee' wakes you up."), ['coffee']);
  assert.deepEqual(picked('‘Coffee’ wakes you up.'), ['coffee']);
  assert.deepEqual(picked("He said 'ice cream' melts."), ['ice-cream']);
  assert.deepEqual(picked('My rocket- it flew.'), ['rocket']);
  assert.deepEqual(picked("The dogs' ball."), picked('The dogs ball.'));
  assert.deepEqual(picked("The rocket's engine."), ['rocket']);
});

test('every picture in the word list exists', () => {
  for (const name of picturesUsed) assert.ok(Object.hasOwn(vocabulary, name), name);
});

test('phrases win over single words, and any form of a word is found', () => {
  assert.deepEqual(picked('Ice cream melts.'), ['ice-cream']);
  assert.deepEqual(picked('The wolves were sleeping.'), ['paw', 'bed']);
  assert.deepEqual(picked('Babies love stories.'), ['baby-carriage', 'heart']);
  assert.deepEqual(picked('And then it was over.'), []);
  assert.deepEqual(picked('The moon is still waiting for your rocket.'), ['moon', 'rocket']);
  assert.deepEqual(picked('We are still waiting.'), ['clock']);
});

test('a past tense or plural without a regular ending finds the picture of its plain form', () => {
  for (const [form, plain] of [
    ['She slept badly.', 'She sleeps badly.'],
    ['He ate it.', 'He eats it.'],
    ['They have eaten.', 'They eat.'],
    ['She wrote it.', 'She writes it.'],
    ['He drove there.', 'He drives there.'],
    ['We swam there.', 'We swim there.'],
    ['They fought there.', 'They fight there.'],
    ['She sang there.', 'She sings there.'],
    ['Three mice.', 'One mouse.'],
    ['Two cacti.', 'One cactus.'],
  ]) {
    assert.notDeepEqual(picked(plain), [], plain);
    assert.deepEqual(picked(form), picked(plain), form);
  }
  // These have a meaning of their own.
  assert.deepEqual(picked('A red rose.'), ['flower']);
  assert.deepEqual(picked('A strange thought.'), ['brain']);
  assert.deepEqual(picked("It won't."), []);
});

test('es and d are cut only from words that really end that way', () => {
  assert.deepEqual(picked('Who cares?'), ['heart']);
  assert.deepEqual(picked('Fine wines get better with age.'), ['glass']);
  assert.deepEqual(picked('Show the red card.'), []);
  assert.deepEqual(picked('His beard grew long.'), []);
  assert.deepEqual(picked('He stares at the sky.'), []);
  assert.deepEqual(picked('The boxes are full of watches.'), ['package']);
  assert.deepEqual(picked('Old buses and new trucks.'), ['bus', 'truck']);
  assert.deepEqual(picked('Running cats.'), ['cat']);

  // The plain form is still found, and the wrong short word is not
  const pairs = (text) => text.split(', ').map((pair) => pair.split(' '));
  const plain =
    'boxes box, watches watch, buses bus, tomatoes tomato, leaves leaf, used use, aged age, running run, cats cat';
  for (const [word, root] of pairs(plain)) assert.ok(formsOf(word).includes(root), `${word} => ${root}`);
  const wrong = 'cares car, wines win, stares star, hates hat, card car, beard bear';
  for (const [word, root] of pairs(wrong)) assert.ok(!formsOf(word).includes(root), `${word} is not ${root}`);
});
