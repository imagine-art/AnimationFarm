// Reads the script of a film aloud, on this computer, and writes down when every word is said.
// The voice is Kokoro (Apache 2.0). The first run downloads the model once, about 90 MB. No account, no key.
//
//   node engine/voice/speak.mjs <project folder>     reads film.json, writes voice/voice.wav and voice/timing.json
//
// Every scene is one entry with "say". Words between *stars* are the key words of the caption.
import fs from 'node:fs';
import path from 'node:path';

const RATE = 24000;
const GAP = 0.28; // seconds of silence between two scenes
const LEAD = 0.15; // seconds before the first word
const TAIL = 1.2; // seconds after the last word, so that the finished picture stays

// In: "Use *one* line."   Out: the words, and which of them are key words
// A star may stand anywhere in a word: “*yes*”, *sun*'s, *well*-known. A word is a key word when a part of it is between stars.
export function readWords(say) {
  const words = [];
  let key = false;
  for (const raw of say.trim().split(/\s+/)) {
    if (raw === '*') continue; // a times sign: 5 * 3
    let marked = false;
    for (const [i, part] of raw.split('*').entries()) {
      if (i) key = !key;
      if (key && /[^.,!?;:…"'“”‘’()–—-]/.test(part)) marked = true;
    }
    const text = raw.replaceAll('*', '');
    if (text) words.push({ text, key: marked });
  }
  return words;
}

// Kokoro gives no times for single words. A sentence is measured exactly, and its words share that time by length.
// We compared nothing smaller than a sentence: expect a word to be up to about 0.2 seconds off.
function placeWords(words, start, seconds) {
  const weight = (w) => w.text.length + 1.5 + (/[.!?…]$/.test(w.text) ? 6 : /[,;:]$/.test(w.text) ? 3.5 : 0);
  const all = words.reduce((sum, w) => sum + weight(w), 0) - (/[.!?…]$/.test(words.at(-1).text) ? 6 : 0);
  let t = start;
  return words.map((w) => {
    const from = t;
    t += (weight(w) / all) * seconds;
    return { ...w, start: round(from), end: round(Math.min(t, start + seconds)) };
  });
}

const round = (x) => Math.round(x * 1000) / 1000;

// Silence at both ends of a clip would push every later scene
function trim(audio) {
  const loud = (i) => Math.abs(audio[i]) > 0.008;
  let a = 0;
  let b = audio.length - 1;
  while (a < b && !loud(a)) a++;
  while (b > a && !loud(b)) b--;
  return audio.slice(Math.max(0, a - RATE * 0.03), Math.min(audio.length, b + RATE * 0.06));
}

export function writeWav(file, samples, rate = RATE, channels = 1) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * channels * 2, 28);
  head.writeUInt16LE(channels * 2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([head, data]));
}

// Without the voice: the same times, at the reading speed of the style
export function guessTiming(film, wordsPerMinute = 150) {
  let t = LEAD;
  const scenes = film.scenes.map((scene) => {
    const words = readWords(scene.say ?? '');
    const seconds = Math.max(scene.seconds ?? 0, words.length ? (words.length / wordsPerMinute) * 60 : scene.seconds ? 0 : 2);
    const made = { start: round(t), end: round(t + seconds), words: words.length ? placeWords(words, t, seconds) : [] };
    t += seconds + GAP + (scene.pause ?? 0);
    return made;
  });
  return { voice: null, duration: round(t - GAP + TAIL), scenes };
}

export async function speak(dir) {
  const film = JSON.parse(fs.readFileSync(path.join(dir, 'film.json'), 'utf8'));
  // A film without spoken words needs no voice
  if (!film.scenes.some((s) => s.say)) {
    const timing = guessTiming(film);
    fs.mkdirSync(path.join(dir, 'voice'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'voice/timing.json'), JSON.stringify(timing, null, 1));
    return timing;
  }
  const { KokoroTTS } = await import('kokoro-js');
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
  const parts = [new Float32Array(RATE * LEAD)];
  let t = LEAD;
  const scenes = [];
  for (const scene of film.scenes) {
    const words = readWords(scene.say ?? '');
    const start = t;
    const timed = [];
    // One clip for each sentence keeps the melody of the voice and gives a measured time
    const sentences = [];
    for (const word of words) {
      if (!sentences.length || /[.!?…]["”’]?$/.test(sentences.at(-1).at(-1).text)) sentences.push([]);
      sentences.at(-1).push(word);
    }
    // The sentences of "aloud" go with those of "say". When their numbers differ, the scene is read in one piece.
    const spoken = scene.aloud?.trim() || undefined;
    let aloud = spoken?.split(/(?<=[.!?…]["”’]?)\s+/);
    if (aloud && sentences.length && aloud.length !== sentences.length) {
      sentences.splice(0, sentences.length, words);
      aloud = [spoken];
    }
    for (const [i, sentence] of sentences.entries()) {
      const text = aloud?.[i] ?? sentence.map((w) => w.text).join(' ');
      const made = await tts.generate(text, { voice: film.voice ?? 'bf_emma', speed: film.speed ?? 1 });
      const clip = trim(made.audio);
      const seconds = clip.length / RATE;
      timed.push(...placeWords(sentence, t, seconds));
      parts.push(clip, new Float32Array(Math.round(RATE * 0.16)));
      t += seconds + Math.round(RATE * 0.16) / RATE;
    }
    const least = scene.seconds ?? 0;
    const rest = Math.max(0, least - (t - start)) + GAP + (scene.pause ?? 0);
    parts.push(new Float32Array(Math.round(RATE * rest)));
    t += Math.round(RATE * rest) / RATE;
    scenes.push({ start: round(start), end: round(t - GAP), words: timed });
  }
  parts.push(new Float32Array(Math.round(RATE * TAIL)));
  t += TAIL;
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  fs.mkdirSync(path.join(dir, 'voice'), { recursive: true });
  writeWav(path.join(dir, 'voice/voice.wav'), all);
  const timing = { voice: film.voice ?? 'bf_emma', duration: round(all.length / RATE), scenes };
  fs.writeFileSync(path.join(dir, 'voice/timing.json'), JSON.stringify(timing, null, 1));
  return timing;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'speak.mjs' && process.argv[2]) {
  const timing = await speak(process.argv[2]);
  console.log(`${timing.duration} seconds, ${timing.scenes.length} scenes`);
}
