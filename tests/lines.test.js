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
  'the U.S. in a name': [
    'The U.S. Army came. The U.K. Government stayed. We left the U.S. Everyone was cold.',
    ['The U.S. Army came.', 'The U.K. Government stayed.', 'We left the U.S.', 'Everyone was cold.'],
  ],
  dates: [
    'The Titanic sank on Apr. 15, 1912. It left in Apr. Few lived.',
    ['The Titanic sank on Apr. 15, 1912.', 'It left in Apr.', 'Few lived.'],
  ],
  'days after a time': [
    'It opens at 9 a.m. Monday. Get up at 5 a.m. Drink water.',
    ['It opens at 9 a.m. Monday.', 'Get up at 5 a.m.', 'Drink water.'],
  ],
  ranks: ['Capt. Smith met Lt. Col. Sanders. They ate.', ['Capt. Smith met Lt. Col. Sanders.', 'They ate.']],
  'initials without spaces': [
    'J.R.R. Tolkien met C.S. Lewis. They wrote.',
    ['J.R.R. Tolkien met C.S. Lewis.', 'They wrote.'],
  ],
  'a letter that ends a sentence': ['Take vitamin C. It helps.', ['Take vitamin C.', 'It helps.']],
  degrees: [
    'A Ph.D. student found it. He got his Ph.D. Then he quit.',
    ['A Ph.D. student found it.', 'He got his Ph.D.', 'Then he quit.'],
  ],
  measures: ['Add 2 tbsp. sugar and 5 lb. 3 oz. flour. Mix.', ['Add 2 tbsp. sugar and 5 lb. 3 oz. flour.', 'Mix.']],
  'letters with dots': [
    'The F.B.I. opened in 1908. She joined the F.B.I. Then she quit.',
    ['The F.B.I. opened in 1908.', 'She joined the F.B.I.', 'Then she quit.'],
  ],
  'other names': ['Elvis, a.k.a. the King, sang. We listened.', ['Elvis, a.k.a. the King, sang.', 'We listened.']],
  companies: [
    'Warner Bros. released it. Warner Bros. Pictures grew. I work at Warner Bros. It is big. Oil Corp. was split.',
    [
      'Warner Bros. released it.',
      'Warner Bros. Pictures grew.',
      'I work at Warner Bros.',
      'It is big.',
      'Oil Corp. was split.',
    ],
  ],
  'places and offices': [
    'Fifth Ave. is long. He lives on Fifth Ave. The rent is high. Ft. Worth and the Dept. of Energy agree.',
    ['Fifth Ave. is long.', 'He lives on Fifth Ave.', 'The rent is high.', 'Ft. Worth and the Dept. of Energy agree.'],
  ],
  'more measures': [
    'It covers 300 sq. miles. Boil it for 3 min. on high. He is 6 ft. He plays.',
    ['It covers 300 sq. miles.', 'Boil it for 3 min. on high.', 'He is 6 ft.', 'He plays.'],
  ],
  'sentences without capitals': ['i like cats. they purr.', ['i like cats.', 'they purr.']],
  'numbered steps': ['1. Wake up.\n2. Drink water\n3. Go out.', ['1. Wake up.', '2. Drink water', '3. Go out.']],
  'numbered steps in one line': [
    '1. Wake up. 2. Drink water. How many? 5. Good.',
    ['1. Wake up.', '2. Drink water.', 'How many?', '5.', 'Good.'],
  ],
  'steps after an introduction': [
    'Here are the steps. 1. Check the lifeboats. 2. Watch for ice.',
    ['Here are the steps.', '1. Check the lifeboats.', '2. Watch for ice.'],
  ],
  'a list following a colon': ['Two steps: 1. Wake up. 2. Walk.', ['Two steps:', '1. Wake up.', '2. Walk.']],
  'a list without punctuation between steps': [
    '1. Wake up 2. Drink water 3. Go out.',
    ['1. Wake up', '2. Drink water', '3. Go out.'],
  ],
  'a number answering a question': ['How many? 1. Good.', ['How many?', '1.', 'Good.']],
  'long numbered steps without full stops': [
    '1. Put your phone in another room before you go to bed tonight\n2. Read',
    ['1. Put your phone in another room before you go to bed tonight', '2. Read'],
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

test('older links can still use the cuts their picture numbers refer to', () => {
  const script = 'Apr. 15. Capt. Smith. The U.S. Army. 1. Wake up. 2. Go.';
  assert.deepEqual(linesOf(script, true), [
    'Apr.',
    '15.',
    'Capt.',
    'Smith.',
    'The U.S.',
    'Army.',
    '1.',
    'Wake up.',
    '2.',
    'Go.',
  ]);
  assert.deepEqual(linesOf(script), ['Apr. 15.', 'Capt. Smith.', 'The U.S. Army.', '1. Wake up.', '2. Go.']);
});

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
