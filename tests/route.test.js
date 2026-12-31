// How a video gets made follows from the style. Nobody chooses a voice, an AI or a tool.
import assert from 'node:assert/strict';
import test from 'node:test';
import { isIdea } from '../src/modules/plan/lines.js';
import { engine, route } from '../src/modules/route/index.js';

const drawn = { pictures: ['drawn'], voice: 'narration', captions: true, music: true };
const generated = { ...drawn, pictures: ['generated'] };
const web = { mode: 'api', edition: 'web', canDraw: true, missing: ['browser-ai', 'computer-ai'] };
const plan = (recipe, words, change) => {
  const { steps, lacks } = route({ recipe, idea: isIdea({ words }), ...web, ...change });
  return [steps.map(({ name, engine }) => (engine ? `${name}: ${engine}` : name)).join(', '), lacks];
};

test('an idea is one sentence that nobody finished, and everything else is a script', () => {
  for (const words of [
    'cats',
    'why cats purr',
    'Why do cats purr?',
    '  the moon landing\n',
    'Dr Who and the Daleks',
    'पानी क्यों ज़रूरी है',
    'پانی کیوں ضروری ہے؟',
  ])
    assert.ok(isIdea({ words }), words);
  for (const words of [
    'The dog ran home.',
    'Two steps: 1) Wake up 2) Walk',
    'Why? Because.',
    'One line\nAnother line',
    '猫为什么叫。',
    'पानी जीवन है।',
    'पानी जीवन है। हमें इसे बचाना चाहिए',
    'پانی زندگی ہے۔',
    'پانی کیوں ضروری ہے؟ یہ زندگی ہے',
    'It is “over.”',
    '',
  ])
    assert.ok(!isIdea({ words }), words);
  assert.ok(!isIdea({ words: 'word '.repeat(41) }));
});

test('a dot after Dr. or U.S. does not make a topic into a script', () => {
  for (const words of [
    'How the U.S. dollar works',
    'How the U.S. Army trains medics',
    'Who Capt. Smith was',
    'Why Apr. 15 matters',
    'How J.R.R. Tolkien invented languages',
    'What a Ph.D. student does',
    'Why Dr. Seuss wrote Green Eggs and Ham',
    'Batman vs. Superman',
    'Why Mr. Rogers mattered',
    'How J. K. Rowling wrote Harry Potter',
    'Life in the U.K. after the war?',
  ])
    assert.ok(isIdea({ words }), words);
  for (const words of [
    'Cats purr. It heals bones.',
    'Dr. Seuss wrote books. Kids loved them.',
    'I earned a B. The next term was harder',
    'I was in the U.S. It was cold',
    'The dog ran home.The cat slept',
    'Capt. Smith left. Then the crew followed',
    'It is 5 p.m. Time to go',
    'How the U.S. dollar works.',
    'Batman vs. Superman.',
  ])
    assert.ok(!isIdea({ words }), words);
});

test('a short form inside a name does not cut a topic in two', () => {
  for (const words of [
    'The history of the U.S. Dollar',
    'How did the U.S. Civil War start?',
    'Why the U.K. National Health Service matters',
    'When the U.N. Charter was signed',
    'Martin Luther King Jr. Day',
    'Why Sammy Davis Sr. Mattered',
    'Apple Inc. Stock in 2020',
    'The story of Acme Co. Ltd. London',
  ])
    assert.ok(isIdea({ words }), words);
  for (const words of [
    'I moved to the U.K. They stayed behind',
    'I met Sam Jr. He waved',
    'We sued Acme Inc. The case is open',
    'She joined the U.N. It was 1990',
    'The U.S. Dollar fell.',
  ])
    assert.ok(!isIdea({ words }), words);
});

test('a drawn style reads a script aloud, and an idea is written first', () => {
  assert.deepEqual(plan(drawn, 'The dog ran home.'), ['speak: kokoro, draw, sound, save', null]);
  assert.deepEqual(plan(drawn, 'why cats purr'), ['write: openrouter, speak: kokoro, draw, sound, save', null]);
  assert.deepEqual(plan(drawn, 'why cats purr', { asIs: true }), ['speak: kokoro, draw, sound, save', null]);
  assert.deepEqual(plan({ ...drawn, voice: 'none' }, 'The dog ran home.'), ['draw, sound, save', null]);
});

test('the AI that asks the least comes first, and an account that is open already asks nothing', () => {
  const [free] = plan(drawn, 'cats', { missing: [] });
  assert.match(free, /^write: browser-ai/);
  const [known] = plan(drawn, 'cats', { missing: [], signedIn: ['deepseek'] });
  assert.match(known, /^write: deepseek/);
});

test('a style that needs a video model gets one, except on the computer alone', () => {
  assert.deepEqual(plan(generated, 'The dog ran home.'), ['speak: kokoro, clip: imagineart, sound, save', null]);
  const alone = { mode: 'local', edition: 'desktop' };
  assert.equal(plan(generated, 'The dog ran home.', alone)[1], 'clip');
  assert.deepEqual(plan(drawn, 'The dog ran home.', { ...alone, missing: ['browser-ai', 'voicebox'] }), [
    'speak: kokoro, draw, sound, save',
    null,
  ]);
  assert.equal(plan(drawn, 'why cats purr', alone)[1], 'write'); // the app is closed
  const withApp = { ...alone, missing: ['browser-ai', 'voicebox'] };
  assert.deepEqual(plan(drawn, 'why cats purr', withApp), [
    'write: computer-ai, speak: kokoro, draw, sound, save',
    null,
  ]);
  assert.equal(plan(generated, 'why cats purr', { mode: 'hybrid', edition: 'desktop' })[1], null);
});

test('a step that nothing can do is named', () => {
  assert.equal(plan(drawn, 'The dog ran home.', { canDraw: false })[1], 'draw');
  assert.equal(plan({ ...drawn, pictures: ['stills'] }, 'The dog ran home.')[1], 'picture');
  assert.equal(plan({ ...drawn, pictures: ['filmed'] }, 'The dog ran home.')[1], null);
});

test('every engine is known by its id', () => {
  assert.equal(engine('imagineart').cost, 'paid');
  assert.equal(engine('nobody'), undefined);
});
