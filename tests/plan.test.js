import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { sceneAt } from '../src/modules/draw/scene-at.js';
import { planScenes } from '../src/modules/plan/index.js';
import { timeLines } from '../src/modules/timing/index.js';

const pictures = JSON.parse(fs.readFileSync(new URL('../src/modules/pictures/pictures.json', import.meta.url)));
const vocabulary = Object.fromEntries(Object.entries(pictures).map(([name, p]) => [name, p.tags]));
const plan = (script) => planScenes({ script, vocabulary });
const SCRIPT = 'Why does coffee wake you up? Coffee has a fake key that jams the lock. So wait an hour, then drink it.';

test('one sentence becomes one scene, with a matching picture', () => {
  const board = plan(SCRIPT);
  assert.equal(board.scenes.length, 3);
  assert.equal(board.scenes[0].line, 'Why does coffee wake you up?');
  assert.deepEqual(
    board.scenes[1].props.map((p) => p.icon),
    ['coffee', 'key'],
  );
});

test('every picture the planner picks exists', () => {
  for (const scene of plan(SCRIPT).scenes) for (const prop of scene.props) assert.ok(vocabulary[prop.icon], prop.icon);
});

test('a long title never ends in half an emoji', () => {
  const title = (script) => plan(script).title;
  assert.equal(title('a'.repeat(59) + '😀 is here.'), 'a'.repeat(59));
  assert.equal(title('a'.repeat(58) + '😀 is here.'), 'a'.repeat(58) + '😀');
  assert.equal(title('a'.repeat(70)), 'a'.repeat(60));
});

test('a sad last line does not celebrate', () => {
  const last = (script) => plan(script).scenes.at(-1).actors[0];
  assert.deepEqual(
    [last('It works. No wonder it hurts.').pose, last('It works. No wonder it hurts.').emotion],
    ['tired', 'sad'],
  );
  for (const line of ['The company failed.', 'Then the market crashed.', 'Nobody saw the problems.', 'It got worse.'])
    assert.deepEqual(
      [last(`It began well. ${line}`).pose, last(`It began well. ${line}`).emotion],
      ['tired', 'sad'],
      line,
    );
  assert.equal(last('It was hard. Now you know.').pose, 'celebrate');
});

test('a date, a rank and the numbers of a list do not get scenes of their own', () => {
  const script =
    'The Titanic sank on Apr. 15, 1912. Capt. Smith went down with it.\n1. Check the lifeboats.\n2. Watch for ice.';
  const { scenes } = planScenes({ script, vocabulary });
  assert.deepEqual(
    scenes.map((scene) => scene.line),
    [
      'The Titanic sank on Apr. 15, 1912.',
      'Capt. Smith went down with it.',
      '1. Check the lifeboats.',
      '2. Watch for ice.',
    ],
  );
  const { duration } = timeLines({ lines: scenes.map((scene) => scene.line) });
  assert.ok(duration < 12, `${duration} seconds`);
});

test('odd input still gives a storyboard', () => {
  const cases = { '': 1, '...': 1, hi: 1, 'It costs 3.5 dollars. That is cheap.': 2, 'چائے کیوں؟ یہ اچھی ہے۔': 1 };
  for (const [text, atLeast] of Object.entries(cases)) assert.ok(plan(text).scenes.length >= atLeast, text);
});

test('very long scripts stop at 40 scenes', () => {
  assert.equal(plan('The dog ran home. '.repeat(400)).scenes.length, 40);
});

test('scenes follow each other with no gap and words stay inside their scene', () => {
  const board = timeLines({ lines: plan(SCRIPT).scenes.map((s) => s.line) });
  let end = 0;
  for (const scene of board.scenes) {
    assert.ok(Math.abs(scene.start - end) < 1e-9);
    end = scene.start + scene.dur;
    assert.ok(scene.words.at(-1).end <= scene.dur);
  }
  assert.equal(board.duration, end);
  assert.equal(sceneAt(board, board.duration + 5), 2);
});

test('words that are also names inside JavaScript are just words', () => {
  for (const word of ['constructor', '__proto__', 'hasOwnProperty'])
    for (const { icon } of plan(`The ${word} built it.`).scenes[0].props)
      assert.ok(Object.hasOwn(vocabulary, icon), icon);
});

test('an octopus and its hearts both appear, in spoken order', () => {
  assert.deepEqual(
    plan('An octopus has three hearts.').scenes[0].props.map((p) => p.icon),
    ['octopus', 'heart'],
  );
});

test('actors follow actions and reactions before choosing a default pose', () => {
  const actor = (line) => plan(line).scenes[0].actors[0];
  assert.equal(actor('The cat pushes the mug.').pose, 'push');
  assert.equal(actor('She threw the ball.').pose, 'push');
  assert.equal(actor('He walks home.').pose, 'walk');
  assert.equal(actor('The vase smashed.').emotion, 'surprised');
  assert.equal(actor('Ouch.').emotion, 'sad');
  assert.equal(actor('A furious cat.').emotion, 'angry');
});

test('a question gets the pose of a question, also in quotes and with other question marks', () => {
  const poses = (script) => plan(script).scenes.map((s) => s.actors[0].pose);
  for (const line of [
    'Why do cats purr?',
    '"Why do cats purr?"',
    '“Why do cats purr?”',
    '猫はなぜ鳴くの？',
    'بلی کیوں بولتی ہے؟',
  ])
    assert.deepEqual(poses(line), ['think'], line);
  assert.equal(poses('Cats purr.\n"But why?"')[1], 'shrug');
  assert.deepEqual(poses('They purr.'), ['celebrate']);
});
