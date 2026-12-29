// The line chart of the shared engine leaves room round the line, below zero too
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window ??= { location: { search: '' } };
const { drawLineChart } = await import('../factory/shared/explainer-engine/core/runtime/primitives.js');

const BOX = { x: 0, y: 0, w: 300, h: 100 };
// Out: how high each value is drawn, 0 = bottom of the box, 100 = top
function heights(values, options) {
  const points = [];
  const ctx = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...at) => {
          if (name === 'lineTo') points.push(at);
          return { addColorStop() {} };
        },
      set: () => true,
    },
  );
  drawLineChart(ctx, null, BOX, values, 1, options);
  // The line itself is drawn last
  return values.map((_, i) => {
    const x = (i / (values.length - 1)) * BOX.w;
    return BOX.h - points.findLast((point) => Math.abs(point[0] - x) < 0.01)[1];
  });
}

for (const values of [
  [-10, -8, -6, -5],
  [-4, 2, -1, 3],
  [5, 8, 6, 10],
])
  test(`${values.join(', ')} are drawn at their own height`, () => {
    const drawn = heights(values);
    const scale = (drawn[1] - drawn[0]) / (values[1] - values[0]);
    values.forEach((value, i) => {
      assert.ok(Math.abs(drawn[i] - drawn[0] - (value - values[0]) * scale) < 0.01, `${value} is drawn at ${drawn[i]}`);
      assert.ok(drawn[i] > 0 && drawn[i] < 100, `${value} touches the edge of the chart`);
    });
  });

test('the limits that a scene gives stay as they are', () => {
  assert.deepEqual(heights([-10, 0, 10], { minVal: -10, maxVal: 10 }).map(Math.round), [0, 50, 100]);
});
