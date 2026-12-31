// The faces that Stickman and Chalkboard share: angry eyebrows go down towards the nose, and sad ones go up.
import assert from 'node:assert/strict';
import test from 'node:test';
import { chalkActor } from '../src/modules/draw/chalk.js';
import { figure } from '../src/modules/draw/figure.js';

const LOOKS = {
  Stickman: (ctx, actor) => figure(ctx, 'stickman', { ink: '#191919', accent: '#CF3032' }, actor),
  Chalkboard: chalkActor,
};

// The two eyebrows of a face, from left to right. No other stroke after the outline of the head is one sloping line.
function browsOf(draw, emotion, side) {
  let line = [];
  const found = [];
  const does = {
    beginPath: () => (line = []),
    moveTo: (...p) => line.push(p),
    lineTo: (...p) => line.push(p),
    stroke: () => line.length === 2 && line[0][1] !== line[1][1] && found.push(line),
  };
  const ctx = new Proxy({}, { get: (own, name) => own[name] ?? does[name] ?? (() => {}) });
  const still = { x: 540, ground: 1430, pose: 'stand', from: 'stand', k: 1, talk: 0, t: 0.4, boil: 0 };
  draw(ctx, { ...still, emotion, side });
  return found.sort(([a], [b]) => a[0] - b[0]);
}

for (const [look, draw] of Object.entries(LOOKS))
  test(`${look} frowns when angry and lifts the inner eyebrows when sad`, () => {
    for (const side of [-1, 1])
      for (const [emotion, inwards] of [
        ['angry', 1],
        ['sad', -1],
      ]) {
        const [left, right, ...more] = browsOf(draw, emotion, side);
        assert.equal(more.length, 0, 'two eyebrows');
        // y grows downwards. The inner end is the right one on the left and the left one on the right.
        assert.equal(Math.sign(left[1][1] - left[0][1]), inwards, `${emotion}, left`);
        assert.equal(Math.sign(right[0][1] - right[1][1]), inwards, `${emotion}, right`);
      }
    assert.equal(browsOf(draw, 'neutral', 1).length, 0);
  });
