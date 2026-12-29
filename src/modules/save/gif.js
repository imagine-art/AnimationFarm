// Job: turn a short part of the frames into a GIF that repeats, on this device.
// In:  { from, seconds, width, height, drawFrame(ctx, t) (may be async), onProgress(0..1), signal }
//      width and height are those of the frame that drawFrame fills. The GIF has the same shape and is WIDE pixels wide
// Out: Blob
import { encodeGif } from './gif-file.js';

const WIDE = 360;
const STEP = 10; // hundredths of a second between two frames. A GIF counts time in these, so 30 a second is not possible
const SHORTEST = 2; // browsers show a frame that asks for less for a tenth of a second

// The moments to draw and how long each one shows. The times add up to the length that was asked for.
export function momentsOf({ from, seconds }) {
  const total = Math.max(SHORTEST, Math.round(seconds * 100));
  const moments = [];
  for (let at = 0; at < total; at += STEP) {
    const delay = Math.min(STEP, total - at);
    if (delay < SHORTEST && moments.length) moments.at(-1).delay += delay;
    else moments.push({ t: from + at / 100, delay });
  }
  return moments;
}

// Which part of the reel to take: so many seconds from a moment on, or the whole scene when seconds is 0.
// Near the end it starts earlier, so that all of it fits.
export function partOf({ at, seconds, scene, duration }) {
  if (!seconds) return { from: scene.start, seconds: Math.min(scene.dur, duration - scene.start) };
  const length = Math.min(seconds, duration);
  return { from: Math.max(0, Math.min(at, duration - length)), seconds: length };
}

export async function saveGif({ from, seconds, width, height, drawFrame, onProgress = () => {}, signal }) {
  const sheet = (w, h) => new OffscreenCanvas(w, h).getContext('2d', { alpha: false, willReadFrequently: w === WIDE });
  const large = sheet(width, height);
  const size = { width: WIDE, height: Math.round((WIDE * height) / width) };
  const small = sheet(size.width, size.height);
  small.imageSmoothingQuality = 'high';
  const moments = momentsOf({ from, seconds });
  // Two bytes for each pixel instead of four. Ten seconds take 46 MB, and all of the frames share one set of colours.
  const encoder = encodeGif(size);
  for (const [i, { t, delay }] of moments.entries()) {
    signal?.throwIfAborted();
    await drawFrame(large, t);
    small.drawImage(large.canvas, 0, 0, size.width, size.height);
    encoder.add(small.getImageData(0, 0, size.width, size.height).data, delay);
    onProgress((0.7 * (i + 1)) / moments.length);
    await new Promise((done) => setTimeout(done, 0)); // the page stays awake
  }
  const parts = [];
  let done = 0;
  for (const part of encoder.finish()) {
    signal?.throwIfAborted();
    parts.push(part);
    onProgress(Math.min(1, 0.7 + (0.3 * ++done) / moments.length));
    await new Promise((next) => setTimeout(next, 0));
  }
  return new Blob(parts, { type: 'image/gif' });
}
