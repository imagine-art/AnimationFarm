// Writes the bytes of a GIF. Plain numbers only, so that Node can test it. The same frames always give the same bytes.
// const encoder = encodeGif({ width, height })
// encoder.add(rgba, delay)   a frame as a canvas gives it, and how long it shows, in hundredths of a second
// encoder.finish()           an iterator over the parts of the file
import { chooseColours } from './gif-colours.js';

const CLEAR = 255; // the colour number that means: this pixel stays as it was
const cellOf = (r, g, b) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
const word = (n) => [n & 255, n >> 8];

export function encodeGif({ width, height }) {
  const frames = [];
  const count = new Uint32Array(65536); // how often each colour is there, with the last bits left out
  const sums = [0, 1, 2].map(() => new Float64Array(65536));

  function add(data, delay) {
    const cells = new Uint16Array(width * height);
    for (let i = 0, p = 0; i < cells.length; i++, p += 4) {
      const cell = (cells[i] = cellOf(data[p], data[p + 1], data[p + 2]));
      count[cell]++;
      for (let c = 0; c < 3; c++) sums[c][cell] += data[p + c];
    }
    frames.push({ cells, delay });
  }

  function* finish() {
    const { palette, numberOf } = chooseColours({ count, sums, most: CLEAR });
    yield header(palette);
    const shown = new Uint8Array(width * height).fill(CLEAR);
    // A frame that changes nothing makes the one before it last longer.
    let waiting;
    for (const { cells, delay } of frames) {
      const box = changed(cells, shown, numberOf);
      if (!box && waiting) waiting.delay += delay;
      else {
        if (waiting) yield image(waiting);
        waiting = { ...box, delay };
      }
    }
    if (waiting) yield image(waiting);
    yield Uint8Array.of(0x3b);
  }

  // The smallest box around the pixels that differ from what already shows. The rest of the box stays clear.
  function changed(cells, shown, numberOf) {
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0, i = 0; y < height; y++)
      for (let x = 0; x < width; x++, i++) {
        if (numberOf[cells[i]] === shown[i]) continue;
        if (x < left) left = x;
        if (x > right) right = x;
        if (top === height) top = y;
        bottom = y;
      }
    if (right < 0) return null;
    const [w, h] = [right - left + 1, bottom - top + 1];
    const pixels = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y + top) * width + x + left;
        const number = numberOf[cells[i]];
        pixels[y * w + x] = number === shown[i] ? CLEAR : number;
        shown[i] = number;
      }
    return { left, top, w, h, pixels };
  }

  function header(palette) {
    const table = new Uint8Array(768);
    table.set(palette);
    const repeat = [0x21, 0xff, 11, ...new TextEncoder().encode('NETSCAPE2.0'), 3, 1, 0, 0, 0]; // for ever
    const start = [...new TextEncoder().encode('GIF89a'), ...word(width), ...word(height), 0xf7, 0, 0];
    return Uint8Array.from([...start, ...table, ...repeat]);
  }

  function image({ left, top, w, h, pixels, delay }) {
    const control = [0x21, 0xf9, 4, 0b101, ...word(delay), CLEAR, 0]; // keep this frame under the next one
    const place = [0x2c, ...word(left), ...word(top), ...word(w), ...word(h), 0, 8];
    const data = squeeze(pixels);
    const out = new Uint8Array(control.length + place.length + data.length);
    out.set(control);
    out.set(place, control.length);
    out.set(data, control.length + place.length);
    return out;
  }

  return { add, finish };
}

// LZW as GIF wants it, with codes of 9 to 12 bits in blocks of at most 255 bytes.
export function squeeze(pixels) {
  const [RESET, END] = [256, 257];
  let out = new Uint8Array(1024);
  let size = 1; // the first byte is the length of the first block
  let block = 0;
  let [bits, held] = [0, 0];
  function byte(value) {
    if (size + 2 > out.length) {
      const more = new Uint8Array(out.length * 2);
      more.set(out);
      out = more;
    }
    out[size++] = value;
    if (size - block === 256) {
      out[block] = 255;
      block = size++;
    }
  }
  function write(code, wide) {
    bits |= code << held;
    for (held += wide; held >= 8; held -= 8, bits >>>= 8) byte(bits & 255);
  }
  const next = new Uint16Array(4096 * 256); // the code for a known run and one more pixel, or 0
  let [free, wide] = [END + 1, 9];
  write(RESET, wide);
  let run = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const at = run * 256 + pixels[i];
    if (next[at]) {
      run = next[at];
      continue;
    }
    write(run, wide);
    if (free === 4096) {
      write(RESET, wide);
      next.fill(0);
      [free, wide] = [END + 1, 9];
    } else {
      if (free === 1 << wide) wide++;
      next[at] = free++;
    }
    run = pixels[i];
  }
  write(run, wide);
  if (free === 1 << wide && wide < 12) wide++; // the reader has added one more run by now
  write(END, wide);
  if (held) byte(bits & 255);
  out[block] = size - block - 1;
  if (out[block]) out[size++] = 0; // an empty block ends the data
  return out.slice(0, size);
}
