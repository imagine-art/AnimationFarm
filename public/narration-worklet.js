// Collect mono samples on the audio thread. Never play the microphone back through the speakers.
class Narration extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.remaining = processorOptions.frames;
    this.block = new Float32Array(2048);
    this.used = 0;
    this.paused = false;
    this.port.onmessage = ({ data }) => {
      if (data === 'stop') this.finish();
      else this.paused = data === 'pause';
    };
  }

  finish() {
    this.remaining = 0;
    if (this.used) this.port.postMessage(this.block.slice(0, this.used));
    this.port.postMessage(null);
    this.port.onmessage = null;
  }

  process(inputs) {
    if (!this.remaining) return false;
    const input = inputs[0][0];
    if (!input || this.paused) return true;
    for (const sample of input) {
      this.block[this.used++] = sample;
      if (this.used === this.block.length) {
        this.port.postMessage(this.block);
        this.used = 0;
      }
      if (--this.remaining === 0) {
        this.finish();
        return false;
      }
    }
    return true;
  }
}
registerProcessor('narration', Narration);
