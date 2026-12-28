// Job: read lines aloud.
// voices()  Out: [{ kind, id, name }]
// speak     In: { lines, voice: { kind: 'builtin' | 'local', id }, onProgress(0..1), signal }
//           Out: one clip for each line: { audio: AudioBuffer, words: [{ text, start, end }], mouth?: [{ start, end, open }] },
//           times from the start of the clip
//           Fails with the code VOICE_FAILED or VOICEBOX_CLOSED
// canRead   In: { text, voice }   Out: false when the voice does not know the language
// openOwnAudio, alignOwnAudio   the person's own recording instead of a voice. See own-audio.js
// listen   hears that recording, so that its captions follow the words. See listen.js
// statedLength   In: File   Out: how many seconds an audio file says it lasts, or 0. It does not open the whole file
// It does not know what a scene is, or where the sound goes.
import { speakLocal, voicesLocal } from './local.js';
import { isKnownSilent } from './silent-chip.js';
import { trim } from './trim.js';
export { canRead } from './can-read.js';
export { alignOwnAudio, openOwnAudio, statedLength } from './own-audio.js';
// Loaded when it is needed, as the built-in voice is, because it starts a worker that imports the model library.
export const listen = async (...args) => (await import('./listen.js')).listen(...args);

const BUILTIN = [
  { kind: 'builtin', id: 'af_bella', name: 'Bella' },
  { kind: 'builtin', id: 'am_fenrir', name: 'Fenrir' },
  { kind: 'builtin', id: 'bf_emma', name: 'Emma, British' },
];
export const voices = async ({ local = true } = {}) => [...BUILTIN, ...(local ? await voicesLocal() : [])];

// Transformers.js stores the model under its original URL. Check that actual entry, since storage can be cleared.
const MODELS = 'https://huggingface.co/met4citizen/Kokoro-82M-v1.0-ONNX-HeadTTS/resolve/main/onnx/';
async function savedModel(fast) {
  try {
    const url = MODELS + (fast ? 'model_q8f16.onnx' : 'model_uint8.onnx');
    return Boolean((await globalThis.caches?.match(url, { cacheName: 'transformers-cache' }))?.ok);
  } catch {
    return false; // private browsing may block inspection
  }
}

// What this device can do. The built-in voice is quick with WebGPU and slow without it.
// A browser can have WebGPU while the computer has no chip for it, or one that lacks the small numbers our voice uses,
// or one that turned out to return only silence.
export async function canSpeak() {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  const fast = Boolean(adapter?.features.has('shader-f16')) && !isKnownSilent();
  return { fast, megabytes: fast ? 86 : 178, saved: await savedModel(fast) };
}

const spoken = new Map(); // finished lines from the last script, so an unchanged line is never read twice
export async function speak({ lines, voice, onProgress = () => {}, signal }) {
  try {
    return await readAll({ lines, voice, onProgress, signal });
  } catch (error) {
    signal?.throwIfAborted();
    error.code ||= 'VOICE_FAILED'; // the browser's own errors can have the code 0
    throw error;
  }
}
async function readAll({ lines, voice, onProgress, signal }) {
  signal?.throwIfAborted();
  const keys = lines.map((text) => `${voice.kind}/${voice.id}/${text}`);
  for (const key of spoken.keys()) if (!keys.includes(key)) spoken.delete(key);
  const clips = [];
  const share = voice.kind === 'builtin' && !spoken.size ? 0.5 : 0; // the first time, half of the bar is the download
  const one =
    voice.kind === 'local'
      ? (text) => speakLocal({ text, voice: voice.id, signal })
      : await (
          await import('./builtin.js')
        ).open({ voice: voice.id, fast: (await canSpeak()).fast, onProgress: (k) => onProgress(k * share), signal });
  for (const [i, text] of lines.entries()) {
    signal?.throwIfAborted();
    const key = keys[i];
    if (!spoken.has(key)) {
      const clip = hasWords(text) ? trim(await one(text)) : pause();
      signal?.throwIfAborted();
      spoken.set(key, clip);
    }
    clips.push(spoken.get(key));
    onProgress(share + ((i + 1) / lines.length) * (1 - share));
  }
  signal?.throwIfAborted();
  return clips;
}
// A line of dots or signs has nothing to say, so it is a short silence.
const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);
const pause = () => ({ audio: new AudioBuffer({ length: 12000, sampleRate: 24000, numberOfChannels: 1 }), words: [] });
