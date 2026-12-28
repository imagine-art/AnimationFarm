// Hears a recording inside the background worker that listen.js starts.
// The page hands this file to the worker as an address, so it cannot import other files of ours.
// In: { samples } at 16 kHz   Out: { progress } from 0 to 1, several times, then { words: [{ text, start, end }] } or { error }
// The model library comes in as a script, as it does for the voice library: the editor's security policy allows it there.
const LIBRARY = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
// whisper-tiny (Apache 2.0) with the times of its words: about 100 languages in 41 MB. The model library keeps it.
const MODEL = 'onnx-community/whisper-tiny_timestamped';
const REVISION = '517244293732ee2d58139af5814231b7e6830a0d';
const RATE = 16000;
const LONGEST = 28; // seconds. The model hears at most 30 at a time
const SHORTEST = 18; // a part ends in the quietest stretch between this and LONGEST, so that no word is cut in two
const QUIET = 10; // steps of 20 milliseconds in that stretch
const READY = 0.3; // of the progress, for the download

self.onmessage = async ({ data: { samples } }) => {
  try {
    const { env, pipeline } = await import(LIBRARY);
    env.allowLocalModels = false;
    env.useWasmCache = true; // keep the runtime's blob loader even when browser storage is unavailable
    const files = new Map();
    const asr = await pipeline('automatic-speech-recognition', MODEL, {
      revision: REVISION,
      dtype: 'q8',
      device: 'wasm',
      progress_callback: ({ status, file, loaded, total }) => {
        if (status !== 'progress' || !(total > 0)) return;
        files.set(file, [loaded, total]);
        const [got, all] = [...files.values()].reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
        self.postMessage({ progress: (READY * got) / all });
      },
    });
    const words = [];
    const all = parts(samples);
    for (const [n, [from, to]] of all.entries()) {
      self.postMessage({ progress: READY + ((1 - READY) * n) / all.length });
      const { chunks } = await asr(samples.subarray(from, to), { return_timestamps: 'word', task: 'transcribe' });
      const [at, most] = [from / RATE, (to - from) / RATE]; // the last word can be said to end long after the part does
      for (const { text, timestamp } of chunks)
        if (text.trim())
          words.push({
            text: text.trim(),
            start: at + timestamp[0],
            end: at + Math.min(most, timestamp[1] ?? timestamp[0]),
          });
    }
    self.postMessage({ words });
  } catch (error) {
    self.postMessage({ error: String(error?.message ?? error) });
  }
};

// [from, to] in samples for each part, at most LONGEST seconds.
function parts(samples) {
  const step = RATE / 50;
  const found = [];
  let from = 0;
  while (samples.length - from > LONGEST * RATE) {
    const first = from + SHORTEST * RATE;
    const power = [];
    for (let at = first; at + step <= from + LONGEST * RATE; at += step) {
      let sum = 0;
      for (let i = at; i < at + step; i++) sum += samples[i] * samples[i];
      power.push(sum);
    }
    // The quietest stretch, so that a part never ends in the short silence inside a word such as "octopus"
    let [best, quietest] = [0, Infinity];
    for (let n = 0; n + QUIET <= power.length; n++) {
      const sum = power.slice(n, n + QUIET).reduce((all, k) => all + k, 0);
      if (sum < quietest) [best, quietest] = [n, sum];
    }
    const cut = first + (best + QUIET / 2) * step;
    found.push([from, cut]);
    from = cut;
  }
  return [...found, [from, samples.length]];
}
