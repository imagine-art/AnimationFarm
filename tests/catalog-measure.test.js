// measure: one sample in, one fingerprint out.
import assert from 'node:assert/strict';
import test from 'node:test';
import { measure, fingerprintOf, vectorFrom, SPACE } from '../src/modules/catalog/measure.js';

const sample = (id, creator, facts) => ({ id, creator, facts });
const REEL = { width: 1080, height: 1920, fps: 30, seconds: 45, bitrate: 4_000_000, shots: 30 };

test('a fingerprint is five numbers, every one of them between 0 and 1', () => {
  const { vector } = measure(sample('a', 'ana', REEL));
  assert.equal(vector.length, 5);
  assert.equal(
    vector.every((value) => value >= 0 && value <= 1),
    true,
  );
});

test('portrait video is told apart from landscape', () => {
  assert.equal(vectorFrom(REEL)[0], 1);
  assert.equal(vectorFrom({ ...REEL, width: 1920, height: 1080 })[0], 0);
  assert.equal(vectorFrom({ width: 1080, height: 1080, fps: 30, seconds: 10, bitrate: 1e6 })[0], 0);
});

test('fps, length and bitrate are scaled against the reference values', () => {
  assert.equal(vectorFrom({ ...REEL, fps: 60 })[1], 1);
  assert.equal(vectorFrom({ ...REEL, fps: 30 })[1], 0.5);
  assert.equal(vectorFrom({ ...REEL, seconds: 90 })[2], 1);
  assert.equal(vectorFrom({ ...REEL, bitrate: 8_000_000 })[3], 1);
  assert.equal(vectorFrom({ ...REEL, bitrate: 80_000_000 })[3], 1, 'above the scale is clamped');
});

test('fast cutting counts shots per minute, and a missing count is a guess', () => {
  assert.equal(vectorFrom({ ...REEL, seconds: 60, shots: 40 })[4], 1);
  assert.equal(vectorFrom({ ...REEL, seconds: 60, shots: 20 })[4], 0.5);
  assert.equal(vectorFrom(REEL)[4], 1, '30 shots in 45 seconds is 40 a minute');
  assert.equal(vectorFrom({ ...REEL, seconds: 90, shots: 30 })[4], 0.5);
});

test('missing facts are filled in and listed, never silently invented', () => {
  const measured = measure(sample('b', 'bed', { width: 1080, height: 1920 }));
  assert.deepEqual(measured.guessed, ['fps', 'seconds', 'bitrate']);
  assert.equal(measured.counted.width, 1080);
  assert.equal(measured.counted.fps, null);
  assert.equal(measured.vector.length, 5);
});

test('a sample must name itself and its creator', () => {
  assert.throws(() => measure(null), /needs a sample/);
  assert.throws(() => measure({ creator: 'ana' }), /needs an id/);
  assert.throws(() => measure({ id: 'a' }), /needs a creator/);
});

test('the fingerprint handed to group carries only what group reads', () => {
  const one = fingerprintOf(sample('c', 'cid', REEL));
  assert.deepEqual(Object.keys(one).sort(), ['creator', 'id', 'space', 'vector']);
  assert.equal(one.space, SPACE);
  assert.deepEqual(fingerprintOf(sample('c', 'cid', REEL)), one, 'the same facts give the same numbers');
});
