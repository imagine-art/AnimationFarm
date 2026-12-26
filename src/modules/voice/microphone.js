import { LONGEST, level } from './own-audio.js';

export const recordingLimit = LONGEST;

// Only a completed take leaves this session. Closing while permission is pending must
// also stop any tracks that arrive after the dialog is gone.
export function microphone({ ready, progress, done, failed }) {
  let context, stream, node;
  let closed = false;
  function close() {
    closed = true;
    if (node) {
      node.port.close();
      node.disconnect();
    }
    stream?.getTracks().forEach((track) => track.stop());
    context?.close().catch(() => {});
    context = null;
  }
  function fail(message) {
    if (closed) return;
    close();
    failed(message);
  }

  async function start() {
    try {
      context = new AudioContext({ sampleRate: 48000 });
      const resumed = context.resume();
      const loaded = context.audioWorklet.addModule(import.meta.env.BASE_URL + 'narration-worklet.js');
      const permission = navigator.mediaDevices.getUserMedia({ audio: true }).then((input) => {
        if (closed) return input.getTracks().forEach((track) => track.stop());
        stream = input;
        const [track] = stream.getAudioTracks();
        track.onended = () => fail('Microphone disconnected. Check the connection and try again.');
        if (track.readyState === 'ended') track.onended();
      });
      await Promise.all([resumed, loaded, permission]);
      if (closed) return;
      const rate = context.sampleRate;
      const blocks = [];
      let length = 0;
      let audible = false;
      node = new AudioWorkletNode(context, 'narration', {
        channelCount: 1,
        channelCountMode: 'explicit',
        processorOptions: { frames: rate * LONGEST },
      });
      node.onprocessorerror = () => fail('Recording stopped unexpectedly. Please try again.');
      node.port.onmessage = ({ data }) => {
        if (closed) return;
        if (data) {
          blocks.push(data);
          length += data.length;
          let peak = 0;
          for (const sample of data) peak = Math.max(peak, Math.abs(sample));
          if (peak > 0.005) audible = true;
          progress(length / rate, peak);
          return;
        }
        if (!audible || length < rate / 4) return fail('No clear audio. Check your microphone and record again.');
        const audio = context.createBuffer(1, length, rate);
        const samples = audio.getChannelData(0);
        let offset = 0;
        for (const block of blocks) {
          samples.set(block, offset);
          offset += block.length;
        }
        close();
        level(samples, rate);
        done(audio);
      };
      context.createMediaStreamSource(stream).connect(node).connect(context.destination);
      ready();
    } catch (error) {
      fail(
        error.name === 'NotAllowedError'
          ? 'Microphone access was denied. Allow it in your browser or use an audio file.'
          : 'Could not open the microphone. Check your input device or use an audio file.',
      );
    }
  }
  start();
  return {
    close,
    pause: (paused) => node.port.postMessage(paused ? 'pause' : 'resume'),
    stop: () => node.port.postMessage('stop'),
  };
}
