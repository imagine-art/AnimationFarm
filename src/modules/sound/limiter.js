// The last step of the sound: as loud as the big apps play it, and without peaks that crackle.
// Plain arrays in, changed in place. Same input, same sound.
import { lufs } from './loudness.js';

const TARGET = -14; // LUFS, what the big apps play at
export const CEILING = 0.75; // -2.5 dBFS. AAC lifts peaks by about 1 dB, and a file may not go over -1
const AHEAD = 0.005; // seconds in which the volume goes down before a peak
const RELEASE = 0.08; // seconds in which it comes back

export function master(channels, rate) {
  let now = lufs(channels, rate);
  // The loudness meter can already be on target, or have no complete window. Neither guarantees safe peaks.
  // Keep a clean, already mastered mix unchanged. If limiting is needed, measure again before adjusting the gain.
  if (
    (!Number.isFinite(now) || Math.abs(now - TARGET) <= 0.1) &&
    channels.some((channel) => channel.some((sample) => Math.abs(sample) > CEILING))
  ) {
    limit(channels, rate);
    now = lufs(channels, rate);
  }
  // Holding the peaks down takes a little loudness away, so it is measured again and corrected.
  for (let round = 0; round < 6 && Number.isFinite(now) && Math.abs(now - TARGET) > 0.1; round++) {
    const volume = 10 ** ((TARGET - now) / 20);
    for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= volume;
    limit(channels, rate);
    now = lufs(channels, rate);
  }
}

// Turns all channels down together, shortly before a peak, and lets them come back slowly.
export function limit(channels, rate) {
  const length = channels[0].length;
  const ahead = Math.round(AHEAD * rate);
  const back = 1 - Math.exp(-1 / (RELEASE * rate));
  const need = new Float32Array(length); // the volume that each moment allows
  for (let i = 0; i < length; i++) {
    let size = 0;
    for (const c of channels) size = Math.max(size, Math.abs(c[i]));
    need[i] = size > CEILING ? CEILING / size : 1;
  }
  // The lowest of the next few milliseconds. `line` holds the moments that can still be the lowest, lowest first.
  const line = new Int32Array(length);
  let first = 0;
  let last = 0;
  let next = 0;
  let gain = 1;
  let sum = ahead + 1; // of the last few gains. Their average is a smooth way down that arrives in time
  const recent = new Float64Array(ahead + 1).fill(1);
  for (let i = 0; i < length; i++) {
    for (; next < length && next <= i + ahead; next++) {
      while (last > first && need[line[last - 1]] >= need[next]) last--;
      line[last++] = next;
    }
    while (line[first] < i) first++;
    gain = Math.min(need[line[first]], gain + (1 - gain) * back);
    const slot = i % (ahead + 1);
    sum += gain - recent[slot];
    recent[slot] = gain;
    const volume = Math.min(need[i], sum / (ahead + 1));
    if (volume < 1 - 1e-9) for (const c of channels) c[i] *= volume;
  }
}
