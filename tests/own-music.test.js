// The person's own music: how loud it is, what is cut off, and how a short track repeats. Plain numbers, no browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openOwnMusic, repeat, tidy } from '../src/modules/sound/own-music.js';
import { lufs } from '../src/modules/sound/loudness.js';

const RATE = 48000;
const tone = (seconds, size = 0.3) =>
  Float32Array.from({ length: seconds * RATE }, (_, i) => size * Math.sin((2 * Math.PI * 440 * i) / RATE));
const quiet = (seconds) => new Float32Array(seconds * RATE);
const join = (...parts) => Float32Array.from(parts.flatMap((part) => [...part]));
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not near ${b}`);
const tidied = (left, right = left) => tidy({ channels: [left, right], rate: RATE });

test('a loud and a soft track end up equally loud', () => {
  for (const size of [0.9, 0.3, 0.02]) near(lufs(tidied(tone(2, size))), -30.5, 0.2, `a tone of ${size}`);
});

test('a track that is nearly silent does not become a loud hiss', () => {
  const [left] = tidied(tone(2, 0.0012));
  assert.ok(Math.max(...left.subarray(0, RATE)) < 0.04);
});

test('both sides keep their balance', () => {
  const [left, right] = tidied(tone(2, 0.4), tone(2, 0.1));
  near(Math.max(...left.subarray(0, RATE)) / Math.max(...right.subarray(0, RATE)), 4, 0.01, 'left to right');
});

test('long silence at the ends is cut off, a short breath and a pause inside stay', () => {
  const [long] = tidied(join(quiet(3), tone(1), quiet(2), tone(1), quiet(4)));
  near(long.length / RATE, 0.3 + 4 + 0.3, 0.01, 'the length without the ends');
  const [short] = tidied(join(quiet(0.2), tone(1), quiet(0.2)));
  near(short.length / RATE, 1.4, 0.001, 'the length with its breath');
});

test('silence is refused', () => {
  assert.equal(tidied(quiet(1)), null);
});

test('no more is kept than the longest reel needs', () => {
  assert.equal(tidied(new Float32Array(200 * RATE).fill(0.1))[0].length, 180 * RATE);
});

test('a short track starts again on its beat until the time is over', () => {
  const ramp = Float32Array.from({ length: 1000 }, (_, i) => i / 1000);
  const [out] = repeat({ channels: [ramp], rate: 1000, seconds: 5.5 });
  assert.equal(out.length, 5500);
  for (const at of [100, 1100, 2100, 4100]) near(out[at], 0.1, 1e-6, `the note at ${at}`);
  assert.equal(out[1000], 0); // no click where the rounds meet
});

test('a long track stops with the reel, and both kinds fade out', () => {
  const flat = new Float32Array(10_000).fill(1);
  for (const seconds of [4, 25]) {
    const [out] = repeat({ channels: [flat], rate: 1000, seconds });
    assert.equal(out.length, seconds * 1000);
    assert.equal(out[0], 1);
    near(out[out.length - 600], 0.5, 0.01, 'half way through the end');
    near(out.at(-1), 0, 0.001, 'the last moment');
  }
});

test('even a click or a reel shorter than the fade gives plain numbers', () => {
  for (const [length, seconds] of [
    [1, 0.5],
    [3, 0.001],
  ]) {
    const [out] = repeat({ channels: [new Float32Array(length).fill(1)], rate: 1000, seconds });
    assert.ok(out.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
  }
});

test('a file that is too big or too long is refused before it is opened', async () => {
  const file = { size: 1, arrayBuffer: () => assert.fail('it was opened') };
  await assert.rejects(openOwnMusic({ file: { ...file, size: 50 * 1024 * 1024 + 1 } }), { code: 'MUSIC_TOO_BIG' });
  await assert.rejects(openOwnMusic({ file, stated: 601 }), { code: 'MUSIC_TOO_LONG' });
});

test('loops shorter than the loudness window play at the same level as longer tracks', () => {
  const played = (seconds, size) => lufs(repeat({ channels: tidied(tone(seconds, size)), rate: RATE, seconds: 6 }));
  const reference = played(2, 0.3);
  for (const size of [0.7, 0.07]) near(played(0.3, size), reference, 0.5, '300 ms loop');
});
