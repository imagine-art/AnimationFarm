import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Feed the audio thread known samples without waiting three minutes for the browser.
function recorder(frames) {
  const messages = [];
  let processor;
  runInNewContext(readFileSync(new URL('../public/narration-worklet.js', import.meta.url), 'utf8'), {
    AudioWorkletProcessor: class {
      port = { postMessage: (message) => messages.push(structuredClone(message)) };
    },
    registerProcessor(name, Processor) {
      assert.equal(name, 'narration');
      processor = new Processor({ processorOptions: { frames } });
    },
  });
  return {
    messages,
    send: (data) => processor.port.onmessage({ data }),
    feed: (samples) => processor.process([[samples]]),
  };
}

test('a pause adds neither silence nor speech and stop flushes the last partial block', () => {
  const { send, feed, messages } = recorder(10);
  feed([1, 2]);
  send('pause');
  feed([3, 4, 5, 6, 7, 8, 9, 10]);
  send('resume');
  feed([11, 12]);
  send('pause');
  send('stop');
  assert.deepEqual(messages, [Float32Array.of(1, 2, 11, 12), null]);
  assert.equal(feed([13]), false);
});

test('automatic stop lands on the exact sample, even in the middle of a block', () => {
  const { feed, messages } = recorder(2050);
  const first = new Float32Array(2048).fill(0.5);
  assert.equal(feed(first), true);
  assert.equal(feed([1, 2, 3, 4]), false);
  assert.deepEqual(messages, [first, Float32Array.of(1, 2), null]);
});
