// The last step of the sound: as loud as the big apps play it, and never above the ceiling.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CEILING, limit, master } from '../src/modules/sound/limiter.js';
import { lufs } from '../src/modules/sound/loudness.js';

const RATE = 48000;
const peak = (channels) => channels.reduce((top, c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), top), 0);
// Quiet music with hard, short plucks, which is what our own music looks like.
const plucks = (seconds, loud) =>
  Float32Array.from({ length: seconds * RATE }, (_, i) => {
    const t = i / RATE;
    const since = t % 0.31;
    return loud * Math.exp(-since * 14) * Math.sin(2 * Math.PI * 220 * t) + 0.02 * Math.sin(2 * Math.PI * 110 * t);
  });

test('the sound ends at -14 LUFS and under the ceiling, however loud it starts', () => {
  for (const loud of [0.02, 0.3, 1.4]) {
    const channels = [plucks(6, loud), plucks(6, loud * 0.8)];
    master(channels, RATE);
    assert.ok(Math.abs(lufs(channels, RATE) + 14) < 0.3, `${loud} ends at ${lufs(channels, RATE)}`);
    assert.ok(peak(channels) <= CEILING + 1e-6, `${loud} peaks at ${peak(channels)}`);
  }
});

test('the volume goes down before a peak and does not bend the wave', () => {
  const tone = Float32Array.from({ length: RATE }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / RATE));
  tone[RATE / 2] = 2;
  const before = tone.slice();
  limit([tone], RATE);
  assert.ok(Math.abs(tone[RATE / 2]) <= CEILING + 1e-6);
  assert.equal(tone[RATE / 4], before[RATE / 4], 'far from the peak nothing changes');
  const gain = (i) => tone[i] / before[i];
  assert.ok(gain(RATE / 2 - 20) < 0.6, 'it is already lower just before the peak');
  for (let i = RATE / 2 - 400; i < RATE / 2 + 400; i++) {
    if (Math.abs(before[i]) < 0.05 || Math.abs(before[i + 1]) < 0.05) continue;
    assert.ok(Math.abs(gain(i + 1) - gain(i)) < 0.02, `a jump at ${i}`);
  }
});

test('silence stays silence', () => {
  const channels = [new Float32Array(RATE), new Float32Array(RATE)];
  master(channels, RATE);
  assert.equal(peak(channels), 0);
});

test('mastering limits transients even when the integrated loudness is already on target', () => {
  const tone = Float32Array.from({ length: 3 * RATE }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / RATE));
  const volume = 10 ** ((-14 - lufs([tone, tone], RATE)) / 20);
  const channels = [tone.map((v) => v * volume), tone.map((v) => v * volume)];
  channels[0][RATE * 1.5] = 1.25;
  assert.ok(Math.abs(lufs(channels, RATE) + 14) < 0.1, 'the loudness correction would be skipped');
  const before = channels[1][RATE * 1.5 - 20];
  master(channels, RATE);
  assert.ok(peak(channels) <= CEILING + 1e-6, 'the transient must stay under the ceiling');
  assert.ok(Math.abs(channels[1][RATE * 1.5 - 20]) < Math.abs(before), 'both channels share the limiting gain');
  assert.ok(Math.abs(lufs(channels, RATE) + 14) < 0.3, 'the finished mix is still near the target');
});

test('a short sound without a complete loudness window still has its peaks limited', () => {
  const channels = [new Float32Array([0, 1.4, -1.2, 0]), new Float32Array([0, 0.7, -0.6, 0])];
  assert.equal(lufs(channels, RATE), -Infinity);
  master(channels, RATE);
  assert.ok(peak(channels) <= CEILING + 1e-6);
  assert.ok(Math.abs(channels[0][1] / channels[1][1] - 2) < 1e-6, 'limiting preserves stereo balance');
  assert.ok(Math.abs(channels[0][2] / channels[1][2] - 2) < 1e-6);
});

test('an already mastered tone below the ceiling is left unchanged', () => {
  const tone = Float32Array.from({ length: RATE }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * i) / RATE));
  const volume = 10 ** ((-14 - lufs([tone, tone], RATE)) / 20);
  const channels = [tone.map((v) => v * volume), tone.map((v) => v * volume)];
  assert.ok(peak(channels) < CEILING);
  const before = channels.map((channel) => channel.slice());
  master(channels, RATE);
  assert.deepEqual(channels, before);
});
