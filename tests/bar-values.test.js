// The bar chart of the shared engine writes the same values lying down as standing up
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window ??= { location: { search: '' } };
const { drawBarChart } = await import('../factory/shared/explainer-engine/core/runtime/primitives.js');

function written(items, options, progress = 2) {
  const texts = [];
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
  drawBarChart(ctx, { drawText: (text) => texts.push(text) }, { x: 0, y: 0, w: 600, h: 300 }, items, progress, options);
  return texts;
}

for (const horizontal of [false, true]) {
  const way = horizontal ? 'horizontal' : 'vertical';
  test(`${way} bars show the "displayValue" of an item`, () => {
    const items = [
      { label: 'A', value: 3.7, displayValue: '$3.7M' },
      { label: 'B', value: 1.2, displayValue: '' },
    ];
    assert.deepEqual(written(items, { horizontal }), ['A', '$3.7M', 'B', '']);
  });
  test(`${way} bars count up with "format", also when there is a "displayValue"`, () => {
    const items = [{ label: 'A', value: 4, displayValue: 'four', format: (v) => `${v.toFixed(0)} km` }];
    assert.deepEqual(written(items, { horizontal }), ['A', '4 km']);
  });
}

test('horizontal bars without either still show the rounded number', () => {
  assert.deepEqual(written([{ label: 'A', value: 3.7 }], { horizontal: true }), ['A', '4']);
});
