import assert from 'node:assert/strict';
import test from 'node:test';
import { fitLines, linesOf } from '../src/modules/plan/lines.js';
import { arrange, putPicture } from '../src/modules/plan/pictures-in-scene.js';

const cases = {
  'plain sentences': ['Why? It ran! It slept.', ['Why?', 'It ran!', 'It slept.']],
  'numbers and addresses': [
    'It costs 3.5 dollars at imagine.art today.',
    ['It costs 3.5 dollars at imagine.art today.'],
  ],
  'a missing space': ['The dog ran home.The cat slept.', ['The dog ran home.', 'The cat slept.']],
  titles: ['Dr. Smith met Mrs. Khan. They talked.', ['Dr. Smith met Mrs. Khan.', 'They talked.']],
  initials: ['J. K. Rowling wrote it. So did I. We all did.', ['J. K. Rowling wrote it.', 'So did I.', 'We all did.']],
  'a short no': ['Did it work? No. It failed. Try No. 5 now.', ['Did it work?', 'No.', 'It failed.', 'Try No. 5 now.']],
  'the U.S.': [
    'The U.S. is big. I was in the U.S. It was cold.',
    ['The U.S. is big.', 'I was in the U.S.', 'It was cold.'],
  ],
  'quotes stay whole': ['"Go home." She left. "Really?" he asked.', ['"Go home."', 'She left.', '"Really?" he asked.']],
  'a pause inside a sentence': ['And then... nothing. The end.', ['And then... nothing.', 'The end.']],
  Urdu: ['چائے کیوں؟ یہ اچھی ہے۔ ہاں۔', ['چائے کیوں؟', 'یہ اچھی ہے۔', 'ہاں۔']],
  Hindi: ['यह चाय है। यह अच्छी है।', ['यह चाय है।', 'यह अच्छी है।']],
  'a list without full stops': ['Cats purr\r\nDogs bark\r\nCows moo', ['Cats purr', 'Dogs bark', 'Cows moo']],
  'an empty line': ['one thing\n\nanother thing', ['one thing', 'another thing']],
  'text wrapped to fit a page': [
    'All day long, your brain makes a chemical that tells you that you\nare tired. It fits.',
    ['All day long, your brain makes a chemical that tells you that you are tired.', 'It fits.'],
  ],
  'only dots': ['...', ['...']],
  nothing: ['  ', ['Hello']],
};
for (const [name, [script, lines]] of Object.entries(cases))
  test(`cutting a script into lines: ${name}`, () => assert.deepEqual(linesOf(script), lines));

test('many short lines are joined so that none is lost', () => {
  const lines = Array.from({ length: 60 }, (_, i) => `Line ${i}.`);
  const fitted = fitLines(lines);
  assert.equal(fitted.length, 40);
  assert.equal(fitted.join(' '), lines.join(' '));
});

test('a storyboard never gets more than 4,000 letters', () => {
  const fitted = fitLines(Array(30).fill('x'.repeat(200)));
  assert.equal(fitted.join('').length, 4000);
  for (const sentence of ['X' + 'x'.repeat(78) + '.', '猫'.repeat(79) + '。']) {
    const script = sentence.repeat(50);
    assert.equal(fitLines(linesOf(script)).join(''), script);
  }
});

test('a picture that is added never stands on the character', () => {
  for (const index of [0, 1, 2]) {
    const { at, props } = arrange({ icons: [], index });
    let scene = { line: 'Hi.', actors: [{ id: 'hero', pose: 'stand', emotion: 'happy', at }], props };
    for (const [slot, icon] of ['cat', 'dog'].entries()) {
      scene = putPicture({ scene, index, slot, icon });
      assert.equal(scene.props[slot].icon, icon);
      for (const p of scene.props) assert.notEqual(p.at, scene.actors[0].at);
    }
  }
});

test('changing a picture leaves the rest as it was', () => {
  const { at, props } = arrange({ icons: ['cat', 'dog'], index: 1 });
  const scene = { line: 'Hi.', actors: [{ id: 'hero', at }], props };
  const next = putPicture({ scene, index: 1, slot: 1, icon: 'cow' });
  assert.deepEqual(next, { ...scene, props: [props[0], { ...props[1], icon: 'cow' }] });
  assert.equal(scene.props[1].icon, 'dog', 'the old scene is not touched');
});

test('a script made to be slow is still split at once', () => {
  // This fits in a link of about 100 letters, and it used to freeze the page of whoever opened that link.
  const started = performance.now();
  linesOf('a'.repeat(5000) + ' ' + 'X1. '.repeat(700));
  assert.ok(performance.now() - started < 1000);
});
