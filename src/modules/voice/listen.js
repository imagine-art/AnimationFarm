// Hears the person's own recording, so that the captions can follow the words that were said.
// listen   In: AudioBuffer, { onProgress(0..1) }   Out: [{ text, start, end }], seconds from the start of the recording
//          alignOwnAudio uses them from then on. Fails with LISTEN_FAILED or LISTEN_SLOW, and the captions stay estimated
// A small speech recognition model comes from Hugging Face the first time and stays in the browser, as the built-in
// voice does, from the same addresses. The recording never leaves the device.
import worker from './listen-worker.js?url&no-inline';
import { remember } from './heard.js';

const RATE = 16000; // what the model hears
const LIMIT = 180_000; // milliseconds without news, as for the built-in voice in patience.js
const fail = (code) => Object.assign(new Error(code), { code });

export async function listen(audio, { onProgress = () => {} } = {}) {
  const samples = await resample(audio);
  // As the voice library does: a worker made from a blob keeps the page's security policy, which allows the model library
  const start = `import ${JSON.stringify(new URL(worker, document.baseURI).href)};`;
  const address = URL.createObjectURL(new Blob([start], { type: 'text/javascript' }));
  const job = new Worker(address, { type: 'module' });
  let timer;
  try {
    const words = await new Promise((done, failed) => {
      const wait = () => {
        clearTimeout(timer);
        timer = setTimeout(failed, LIMIT, fail('LISTEN_SLOW'));
      };
      wait();
      job.onmessage = ({ data }) => {
        if (data.progress !== undefined) {
          wait();
          return onProgress(data.progress);
        }
        if (data.words) return done(data.words);
        console.warn('Listening stopped:', data.error);
        failed(fail('LISTEN_FAILED'));
      };
      job.onerror = (event) => {
        event.preventDefault();
        failed(fail('LISTEN_FAILED'));
      };
      job.postMessage({ samples }, [samples.buffer]);
    });
    remember(audio, words);
    onProgress(1);
    return words;
  } finally {
    clearTimeout(timer);
    job.terminate();
    URL.revokeObjectURL(address);
  }
}

async function resample(audio) {
  const context = new OfflineAudioContext(1, Math.ceil(audio.duration * RATE), RATE);
  const source = new AudioBufferSourceNode(context, { buffer: audio });
  source.connect(context.destination);
  source.start();
  return (await context.startRendering()).getChannelData(0);
}
