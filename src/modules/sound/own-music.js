// The person's own music: one file that plays under the whole reel.
// openOwnMusic   In: { file, stated }, where stated is the length in seconds that the file gives, or 0
//                Out: AudioBuffer, stereo, 48 kHz, as loud as our own music, with no more than the longest reel needs
//                Fails with MUSIC_TOO_BIG, MUSIC_TOO_LONG or MUSIC_UNREADABLE
// playFor        In: that AudioBuffer and seconds   Out: AudioBuffer of exactly that length, which fades out
import { lufs } from './loudness.js';

const RATE = 48000;
const BIGGEST = 50 * 1024 * 1024; // bytes
const LONGEST = 600; // seconds. A longer one would fill the memory of a phone while it is being opened
const KEPT = 180; // seconds, as long as the longest reel
const FADE = 1.2; // seconds, like the end of our own music
const LOUD = -30.5; // LUFS, as loud as our own music before the mix
const MOST = 30; // times louder. More would only lift the noise
const SILENT = 0.001; // about -60 dBFS
const BREATH = 0.3; // seconds of silence that may stay at each end. The rest would be a hole between two rounds
const JOIN = 0.01; // seconds. Just long enough that the cut between two rounds does not click

const fail = (code) => Object.assign(new Error(code), { code });

export async function openOwnMusic({ file, stated = 0 }) {
  if (file.size > BIGGEST) throw fail('MUSIC_TOO_BIG');
  if (stated > LONGEST) throw fail('MUSIC_TOO_LONG');
  let sound;
  try {
    sound = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw fail('MUSIC_UNREADABLE');
  }
  if (sound.duration > LONGEST) throw fail('MUSIC_TOO_LONG');
  const sides = [0, Math.min(1, sound.numberOfChannels - 1)]; // one channel plays on both sides
  const channels = tidy({ channels: sides.map((c) => sound.getChannelData(c)), rate: RATE });
  if (!channels) throw fail('MUSIC_UNREADABLE');
  return buffer(channels);
}

export const playFor = (track, seconds) =>
  buffer(repeat({ channels: [0, 1].map((c) => track.getChannelData(c)), rate: RATE, seconds }));

function buffer(channels) {
  const audio = new AudioBuffer({ length: channels[0].length, sampleRate: RATE, numberOfChannels: 2 });
  channels.forEach((samples, c) => audio.copyToChannel(samples, c));
  return audio;
}

// ---------- plain numbers from here on, so that Node can test it ----------

// Cuts long silence off both ends, keeps what a reel can use, and evens out the volume. Null when all of it is silent.
export function tidy({ channels, rate }) {
  const heard = (i) => channels.some((samples) => Math.abs(samples[i]) > SILENT);
  const { length } = channels[0];
  let [first, last] = [0, length - 1];
  while (first < length && !heard(first)) first++;
  if (first === length) return null;
  while (!heard(last)) last--;
  const room = Math.round(BREATH * rate);
  const from = Math.max(0, first - room);
  const to = Math.min(length, last + 1 + room, from + KEPT * rate);
  const kept = channels.map((samples) => samples.slice(from, to));
  // The meter needs one 400 ms block. Measure shorter loops repeated, without changing their length.
  const window = Math.round(rate * 0.4);
  const measured =
    kept[0].length >= window
      ? kept
      : kept.map((samples) => Float32Array.from({ length: window }, (_, i) => samples[i % samples.length]));
  const loud = lufs(measured, rate);
  const volume = Number.isFinite(loud) ? Math.min(MOST, 10 ** ((LOUD - loud) / 20)) : 1;
  for (const samples of kept) for (let i = 0; i < samples.length; i++) samples[i] *= volume;
  return kept;
}

// Plays a short track again until the time is over, and stops a long one there. A loop made to repeat stays on its beat.
export function repeat({ channels, rate, seconds }) {
  const length = Math.ceil(seconds * rate);
  const round = channels[0].length;
  const join = Math.max(1, Math.min(Math.round(JOIN * rate), Math.floor(round / 2)));
  const fade = Math.min(Math.round(FADE * rate), length);
  return channels.map((samples) => {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const at = i % round;
      const before = i < round ? 1 : Math.min(1, at / join); // nothing is cut before the first round
      const after = Math.min(1, (round - at) / join);
      const end = Math.min(1, (length - i) / fade);
      out[i] = samples[at] * before * after * end;
    }
    return out;
  });
}
