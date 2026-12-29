import assert from 'node:assert/strict';
import test from 'node:test';
import { fitFrame, frameSize } from '../src/modules/draw/format.js';

test('portrait keeps the original canvas and drawing order', () => {
  const ctx = {};
  const calls = [];
  fitFrame(
    ctx,
    undefined,
    (pen) => calls.push(pen),
    (pen) => calls.push(pen),
  );
  assert.deepEqual(calls, [ctx, ctx]);
  assert.deepEqual(frameSize('portrait'), { width: 1080, height: 1920 });
});
test('square and landscape preserve the whole stage and place text in the same coordinates', (t) => {
  const original = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class {
    constructor(width, height) {
      Object.assign(this, { width, height });
    }
    getContext() {
      return { canvas: this, drawImage() {} };
    }
  };
  t.after(() => {
    if (original) globalThis.OffscreenCanvas = original;
    else delete globalThis.OffscreenCanvas;
  });
  for (const [format, width] of [
    ['square', 1080],
    ['landscape', 1920],
  ]) {
    const draws = [],
      transforms = [];
    const ctx = {
      save() {},
      restore() {},
      drawImage(...args) {
        draws.push(args);
      },
      translate(...args) {
        transforms.push(args);
      },
      scale(...args) {
        transforms.push(args);
      },
    };
    let stage;
    fitFrame(
      ctx,
      format,
      (pen) => {
        stage = pen.canvas;
      },
      (pen) => {
        assert.equal(pen, ctx);
        assert.equal(draws.length, 2);
      },
    );
    assert.deepEqual(frameSize(format), { width, height: 1080 });
    assert.deepEqual(draws[0].slice(1), [0, 0, width, 1080]);
    assert.deepEqual(draws[1], [stage, (width - 607.5) / 2, 0, 607.5, 1080]);
    assert.deepEqual(transforms, [
      [width / 2, 540],
      [0.5625, 0.5625],
      [-540, -960],
    ]);
  }
});
