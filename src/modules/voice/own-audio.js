// The person's own recording: one file that holds the whole script. This finds where each line starts in it.
// openOwnAudio   In: File   Out: AudioBuffer with one channel. Fails with AUDIO_TOO_BIG, AUDIO_TOO_LONG or AUDIO_UNREADABLE
// alignOwnAudio  In: { audio, lines }   Out: one clip for each line. They follow each other without a gap, so they are `joined`.
//                There are fewer clips than lines when the recording is much too short for the script.

const RATE = 48000;
const BIGGEST = 50 * 1024 * 1024; // bytes
export const LONGEST = 180; // seconds
const LOUD = 0.2; // about -14 dBFS, as loud as the built-in voice speaks
const MOST = 30; // times louder. More would only lift the noise of an empty room

const STEP = 0.02; // seconds. Loudness is measured in steps this long
const QUIET = 3e-5; // power, about -45 dBFS
const PAUSE = 0.18; // seconds
const RUN_ON = 0.5; // how bad a cut without a pause is, next to a line that is far too long or too short
const FASTEST = 25; // letters a second. Nobody reads faster, so such a recording does not hold the whole script
const USUAL = 15; // letters a second

const fail = (code) => Object.assign(new Error(code), { code });

export async function openOwnAudio(file) {
  if (file.size > BIGGEST) throw fail('AUDIO_TOO_BIG');
  // An hour of talking would fill the memory while it is being opened. The length in the file can be an estimate,
  // so here only a file that is far too long is refused.
  if ((await statedLength(file)) > LONGEST * 2) throw fail('AUDIO_TOO_LONG');
  let sound;
  try {
    sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw fail('AUDIO_UNREADABLE');
  }
  if (sound.duration > LONGEST) throw fail('AUDIO_TOO_LONG');
  const audio = new AudioBuffer({ length: sound.length, sampleRate: sound.sampleRate, numberOfChannels: 1 });
  const samples = audio.getChannelData(0);
  for (let c = 0; c < sound.numberOfChannels; c++) {
    const channel = sound.getChannelData(c);
    for (let i = 0; i < samples.length; i++) samples[i] += channel[i] / sound.numberOfChannels;
  }
  level(samples, audio.sampleRate);
  return audio;
}

// Store a microphone take in the same browser-local draft format as an uploaded audio file.
export function ownAudioFile(audio) {
  const samples = audio.getChannelData(0);
  const size = samples.length * 2;
  const data = new DataView(new ArrayBuffer(44 + size));
  const tag = (offset, name) => {
    for (let i = 0; i < name.length; i++) data.setUint8(offset + i, name.charCodeAt(i));
  };
  tag(0, 'RIFF');
  data.setUint32(4, size + 36, true);
  tag(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, audio.sampleRate, true);
  data.setUint32(28, audio.sampleRate * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  tag(36, 'data');
  data.setUint32(40, size, true);
  for (let i = 0; i < samples.length; i++)
    data.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return new File([data], 'recording.wav', { type: 'audio/wav' });
}
export function statedLength(file) {
  return new Promise((done) => {
    const url = URL.createObjectURL(file);
    const player = new Audio();
    const answer = (seconds) => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      done(Number.isFinite(seconds) ? seconds : 0);
    };
    player.onloadedmetadata = () => answer(player.duration);
    player.onerror = () => answer(0);
    const timeout = setTimeout(answer, 3000, 0); // some phones do not look into a file before someone presses play
    player.preload = 'metadata';
    player.src = url;
  });
}

export function alignOwnAudio({ audio, lines }) {
  const samples = audio.getChannelData(0);
  return cutRecording({ samples, rate: audio.sampleRate, lines }).map(({ from, to, words }) => {
    const part = new AudioBuffer({ length: to - from, sampleRate: audio.sampleRate, numberOfChannels: 1 });
    part.copyToChannel(samples.subarray(from, to), 0);
    return { audio: part, words, joined: true };
  });
}

// ---------- plain numbers from here on, so that Node can test it ----------

// The power of each step, from the first to the last.
function powers(samples, rate) {
  const step = Math.round(rate * STEP);
  return Float32Array.from({ length: Math.ceil(samples.length / step) }, (_, n) => {
    let power = 0;
    for (let i = n * step; i < Math.min(samples.length, (n + 1) * step); i++) power += samples[i] * samples[i];
    return power / step;
  });
}
const share = (list, k) => list.toSorted()[Math.floor(k * (list.length - 1))] ?? 0;

// Changes the samples in place, so that a recording made far from the microphone is not lost under the music.
export function level(samples, rate) {
  const loud = Math.sqrt(share(powers(samples, rate), 0.95));
  if (!loud) return;
  const volume = Math.min(MOST, LOUD / loud);
  for (let i = 0; i < samples.length; i++) samples[i] *= volume;
}

// Out: [{ from, to, words: [{ text, start, end }] }]. from and to count samples. The word times are in seconds from `from`.
export function cutRecording({ samples, rate, lines }) {
  const step = Math.round(rate * STEP);
  const talk = talking(powers(samples, rate));
  // A place in `talk` as a place in the samples. In a pause that is the middle of it.
  const sample = (place) => {
    if (place <= 0) return Math.max(0, talk[0] * step - Math.round(rate * 0.03));
    if (place >= talk.length) return Math.min(samples.length, (talk.at(-1) + 1) * step + Math.round(rate * 0.06));
    return Math.round(((talk[place - 1] + 1 + talk[place]) / 2) * step);
  };
  const said = linesIn(lines, talk.length * STEP);
  const places = endsOf(said, talk);
  return said.map((line, i) => {
    const [a, b] = [places[i], places[i + 1]];
    const from = sample(a);
    const time = (place) => (talk[Math.min(Math.floor(place), talk.length - 1)] * step - from) / rate;
    const end = Math.min(time(b - 1) + STEP, (sample(b) - from) / rate);
    const words = spread(line).map(([text, k, next]) => ({
      text,
      start: Math.max(0, time(a + k * (b - a))),
      end: next < 1 ? Math.max(0, time(a + next * (b - a))) : end,
    }));
    return { from, to: sample(b), words };
  });
}

// The numbers of the steps with a voice in them. Pauses of 0.18 seconds or more are left out, shorter ones belong to the words.
function talking(power) {
  // In a noisy room a pause is louder than -45 dBFS. It is still close to the quietest moments, and far below the voice.
  const limit = Math.max(QUIET, Math.min(share(power, 0.1) * 4, share(power, 0.95) / 16));
  const loud = [...power.keys()].filter((n) => power[n] >= limit);
  const talk = loud.flatMap((n, i) => {
    const gap = i ? n - loud[i - 1] : 1;
    return gap > PAUSE / STEP ? [n] : Array.from({ length: gap }, (_, k) => n - gap + 1 + k);
  });
  return talk.length ? talk : [...power.keys()];
}

// Finds a pause for the end of every line, for all lines at once, so that each line gets about its share of the talking.
// Taking the nearest pause line by line goes wrong for the whole rest of the script after one mistake.
// When a reader runs lines together, there is no pause for that cut, and it goes by the number of letters.
function endsOf(lines, talk) {
  const pauses = [...talk.keys()].filter((p) => p && talk[p] - talk[p - 1] > PAUSE / STEP);
  const spots = [0, ...pauses, talk.length];
  const letters = lines.reduce((n, line) => n + line.length, 0);
  let sum = 0;
  const wish = [0, ...lines.map((line) => ((sum += line.length) / letters) * talk.length)];
  // best[i][j]: how badly the first i lines fit when they end at spot j, and the step before it.
  const best = wish.map(() => spots.map(() => ({ cost: Infinity })));
  best[0][0].cost = 0;
  for (let i = 1; i < wish.length; i++)
    for (let j = 1; j < spots.length; j++)
      for (let a = i - 1; a >= 0 && (i - a - 1) * RUN_ON < best[i][j].cost; a--)
        for (let b = j - 1; b >= 0; b--) {
          const times = (spots[j] - spots[b]) / (wish[i] - wish[a]);
          if (times > 4) break;
          if (times < 0.25 || best[a][b].cost === Infinity) continue;
          const cost = best[a][b].cost + Math.log(times) ** 2 + (i - a - 1) * RUN_ON;
          if (cost < best[i][j].cost) best[i][j] = { cost, a, b };
        }
  const ends = [talk.length];
  for (let i = lines.length, j = spots.length - 1; i > 0;) {
    const { a, b } = best[i][j];
    const k = (spots[j] - spots[b]) / (wish[i] - wish[a]);
    for (let n = i - 1; n >= a; n--) ends.unshift(Math.round(spots[b] + (wish[n] - wish[a]) * k));
    [i, j] = [a, b];
  }
  return ends;
}

// The lines that fit in the recording. The rest of the script comes after it, without a voice.
function linesIn(lines, seconds) {
  let room = seconds * FASTEST;
  if (lines.every((line) => (room -= line.length) >= 0)) return lines;
  room = seconds * USUAL;
  return lines.slice(
    0,
    Math.max(
      1,
      lines.findIndex((line) => (room -= line.length) < 0),
    ),
  );
}

// [text, from, to] for each word, as shares of the line. Longer words take longer. A short one still takes a moment.
function spread(line) {
  const texts = line.trim().split(/\s+/);
  const weight = (text) => text.length + 6;
  const all = texts.reduce((n, text) => n + weight(text), 0);
  let at = 0;
  return texts.map((text) => [text, at / all, (at += weight(text)) / all]);
}
