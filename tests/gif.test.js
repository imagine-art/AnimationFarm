// The GIF file, read back by a decoder of our own. No browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeGif } from '../src/modules/save/gif-file.js';
import { momentsOf, partOf } from '../src/modules/save/gif.js';

function unpack(data) {
  const codes = [];
  let [bit, wide, table, before] = [0, 9, [], null];
  const reset = () => ([table, wide, before] = [Array.from({ length: 258 }, (_, i) => [i]), 9, null]);
  reset();
  for (;;) {
    let code = 0;
    for (let i = 0; i < wide; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
    if (code === 257) return codes;
    if (code === 256) {
      reset();
      continue;
    }
    const run = code < table.length ? table[code] : [...before, before[0]];
    codes.push(...run);
    if (before && table.length < 4096) {
      table.push([...before, run[0]]);
      if (table.length === 1 << wide && wide < 12) wide++;
    }
    before = run;
  }
}
// => { width, height, repeats, frames: [{ delay, box, pixels: [[r, g, b], ...] }] }, with each frame drawn over the last
function read(bytes) {
  const word = (at) => bytes[at] | (bytes[at + 1] << 8);
  const text = String.fromCharCode(...bytes.slice(0, 6));
  assert.equal(text, 'GIF89a');
  const [width, height] = [word(6), word(8)];
  const palette = bytes.slice(13, 13 + 768);
  const shown = new Array(width * height).fill(null);
  const frames = [];
  let [at, delay, repeats] = [781, 0, null];
  const blocks = () => {
    const data = [];
    for (; bytes[at]; at += bytes[at] + 1) data.push(...bytes.slice(at + 1, at + 1 + bytes[at]));
    at++;
    return data;
  };
  while (bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) {
      const kind = bytes[at + 1];
      at += 2;
      const data = blocks();
      if (kind === 0xf9) delay = data[1] | (data[2] << 8);
      else repeats = data.slice(-2).join();
    } else {
      assert.equal(bytes[at], 0x2c);
      const [x, y, w, h] = [1, 3, 5, 7].map((n) => word(at + n));
      at += 11;
      const numbers = unpack(blocks());
      assert.equal(numbers.length, w * h);
      numbers.forEach((n, i) => {
        if (n !== 255) shown[(y + Math.floor(i / w)) * width + x + (i % w)] = [...palette.slice(n * 3, n * 3 + 3)];
      });
      frames.push({ delay, box: [x, y, w, h], pixels: [...shown] });
    }
  }
  assert.equal(at, bytes.length - 1, 'nothing after the end');
  return { width, height, repeats, frames };
}
const file = (encoder) => Uint8Array.from([...encoder.finish()].flatMap((part) => [...part]));
const image = (width, height, colourAt) =>
  Uint8ClampedArray.from(
    Array.from({ length: width * height }, (_, i) => [...colourAt(i % width, Math.floor(i / width)), 255]).flat(),
  );
const near = (a, b, most) => a.every((value, c) => Math.abs(value - b[c]) <= most);

test('flat colours come back exactly, with the times that were asked for', () => {
  const colours = [[250, 17, 201], [0, 0, 0], [255, 255, 255], [13, 130, 77]]; // prettier-ignore
  const encoder = encodeGif({ width: 7, height: 5 });
  const at = (step) => (x, y) => colours[(x + y * 2 + step) % 4];
  for (const step of [0, 1, 2]) encoder.add(image(7, 5, at(step)), 10 + step);
  const gif = read(file(encoder));
  assert.deepEqual([gif.width, gif.height, gif.repeats], [7, 5, '0,0']);
  assert.deepEqual(
    gif.frames.map((f) => f.delay),
    [10, 11, 12],
  );
  gif.frames.forEach(({ pixels }, step) =>
    pixels.forEach((colour, i) => assert.deepEqual(colour, at(step)(i % 7, Math.floor(i / 7)))),
  );
});

test('only the part that changed is stored, and a still moment makes the frame last longer', () => {
  const encoder = encodeGif({ width: 20, height: 20 });
  const dot = (x0) => image(20, 20, (x, y) => (x === x0 && y === 4 ? [255, 0, 0] : [0, 0, 255]));
  for (const x of [3, 3, 3, 9, 9]) encoder.add(dot(x), 10);
  const { frames } = read(file(encoder));
  assert.deepEqual(
    frames.map(({ delay, box }) => [delay, box]),
    [
      [30, [0, 0, 20, 20]],
      [20, [3, 4, 7, 1]],
    ],
  );
  assert.deepEqual(frames[1].pixels[4 * 20 + 3], [0, 0, 255]);
  assert.deepEqual(frames[1].pixels[4 * 20 + 9], [255, 0, 0]);
});

test('a noisy frame survives, however long its codes get', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [width, height] of [
    [1, 1],
    [2, 1],
    [254, 1],
    [255, 1],
    [256, 1],
    [40, 96],
    [160, 160],
  ]) {
    // prettier-ignore
    const greys = Array.from({ length: width * height }, () => Math.floor(random() * 32) * 8);
    const encoder = encodeGif({ width, height });
    encoder.add(image(width, height, (x, y) => [0, 0, 0].fill(greys[y * width + x])), 10); // prettier-ignore
    const [{ pixels }] = read(file(encoder)).frames;
    pixels.forEach((colour, i) => assert.deepEqual(colour, [0, 0, 0].fill(greys[i]), `${width} by ${height}`));
  }
});

test('with more colours than a GIF can hold, each one gets a close one', () => {
  const encoder = encodeGif({ width: 128, height: 128 });
  const blend = (x, y) => [x * 2, y * 2, 128];
  encoder.add(image(128, 128, blend), 10);
  const [{ pixels }] = read(file(encoder)).frames;
  assert.ok(new Set(pixels.map(String)).size <= 255);
  assert.ok(pixels.every((colour, i) => near(colour, blend(i % 128, Math.floor(i / 128)), 28)));
});

test('the same frames give the same bytes', () => {
  const make = () => {
    const encoder = encodeGif({ width: 32, height: 32 });
    for (const k of [1, 2]) encoder.add(image(32, 32, (x, y) => [x * 7, y * 7, k * 90]), 10); // prettier-ignore
    return file(encoder);
  };
  assert.deepEqual(make(), make());
});

test('the frames add up to the exact length, and none is too short for a browser', () => {
  for (const seconds of [0.004, 0.1, 0.11, 0.12, 1.6, 2.437, 2.999, 3, 6, 10, 179.99]) {
    const moments = momentsOf({ from: 1.5, seconds });
    const total = moments.reduce((sum, { delay }) => sum + delay, 0);
    assert.equal(total, Math.max(2, Math.round(seconds * 100)), `${seconds}`);
    assert.ok(moments.every(({ delay }) => delay >= 2 && delay <= 11));
    assert.equal(moments[0].t, 1.5);
    assert.ok(moments.at(-1).t <= 1.5 + seconds, `${seconds}`);
  }
});

test('a start near the end moves back, and the whole scene follows its cut', () => {
  const [duration, scene] = [8, { start: 5, dur: 3 }];
  assert.deepEqual(partOf({ at: 2, seconds: 3, scene, duration }), { from: 2, seconds: 3 });
  assert.deepEqual(partOf({ at: 7.5, seconds: 3, scene, duration }), { from: 5, seconds: 3 });
  assert.deepEqual(partOf({ at: 4, seconds: 10, scene, duration }), { from: 0, seconds: 8 });
  assert.deepEqual(partOf({ at: 6, seconds: 0, scene, duration }), { from: 5, seconds: 3 });
  assert.deepEqual(partOf({ at: 6, seconds: 0, scene: { start: 5, dur: 4 }, duration }), { from: 5, seconds: 3 });
});
