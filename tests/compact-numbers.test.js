// Short numbers on the charts of the shared engine
import assert from 'node:assert/strict';
import test from 'node:test';

const { formatCompact } = await import('../factory/shared/explainer-engine/core/runtime/motion.js');

test('a number that rounds up to the next unit is written in that unit', () => {
  const cases = [
    [999, 0, '999'],
    [999.96, 1, '1.0K'],
    [1000, 1, '1.0K'],
    [999_949, 1, '999.9K'],
    [999_950, 1, '1.0M'],
    [999_600, 0, '1M'],
    [999_950, 2, '999.95K'],
    [999_999_999, 1, '1.0B'],
    [-999_950, 1, '-1.0M'],
    [1_250_000, 1, '1.3M'],
    [2e12, 0, '2000B'],
    [0, 1, '0.0'],
  ];
  for (const [value, decimals, text] of cases) assert.equal(formatCompact(value, decimals), text, `${value}`);
});
