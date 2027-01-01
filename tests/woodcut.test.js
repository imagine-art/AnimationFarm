import assert from 'node:assert/strict';
import test from 'node:test';
import { woodcutActor, woodcutBg, woodcutProp } from '../src/modules/draw/woodcut.js';

function record(draw) {
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...args) =>
          calls.push([name, ...args]),
      set: (_, name, value) => (calls.push([name, value]), true),
    },
  );
  draw(ctx);
  assert.ok(calls.every((call) => call.every((arg) => typeof arg !== 'number' || Number.isFinite(arg))));
  return calls;
}
test('woodcut backgrounds have deterministic carved texture and distinct settings', () => {
  const render = (setting, props = []) => record((ctx) => woodcutBg(ctx, setting, 1430, props));
  const outdoors = render('outside');
  assert.deepEqual(outdoors, render('outside'));
  for (const setting of ['night', 'room', 'city']) assert.notDeepEqual(outdoors, render(setting));
  assert.notDeepEqual(outdoors, render('outside', [{ icon: 'sun' }]));
  assert.ok(outdoors.some(([method]) => method === 'clip'));
});
test('woodcut actor follows shared poses, motion and speech', () => {
  const actor = {
    x: 540,
    ground: 1430,
    pose: 'stand',
    from: 'stand',
    k: 1,
    emotion: 'happy',
    side: 1,
    up: false,
    talk: 0,
    t: 1,
  };
  const render = (changes) => record((ctx) => woodcutActor(ctx, { ...actor, ...changes }));
  const first = render({});
  assert.deepEqual(first, render({}));
  assert.notDeepEqual(first, render({ talk: 1 }));
  assert.notDeepEqual(first, render({ pose: 'walk' }));
  assert.notDeepEqual(first, render({ emotion: 'angry' }));
});
test('woodcut props handle paths and dots', () => {
  const calls = record((ctx) =>
    woodcutProp(
      ctx,
      [
        { m: [[1, 1]] },
        {
          m: [
            [0, 0],
            [30, 0],
            [30, 30],
            [0, 0],
          ],
        },
      ],
      3,
    ),
  );
  assert.ok(calls.some(([method]) => method === 'clip'));
  assert.ok(calls.some(([method]) => method === 'stroke'));
});
