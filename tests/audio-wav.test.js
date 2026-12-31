import assert from 'node:assert/strict';
import test from 'node:test';
import { audioWav } from '../src/modules/save/wav.js';

test('stereo WAV preserves channel order, sample rate, silence and common peak scaling', async () => {
  const channels = [Float32Array.of(0, 2, -0.5, NaN), Float32Array.of(0, -2, 0.5, 0)];
  const blob = audioWav({ numberOfChannels: 2, sampleRate: 48000, length: 4, getChannelData: (c) => channels[c] });
  const out = Buffer.from(await blob.arrayBuffer());
  assert.equal(blob.type, 'audio/wav');
  assert.equal(out.toString('ascii', 0, 4), 'RIFF');
  assert.equal(out.readUInt32LE(4), out.length - 8);
  assert.equal(out.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(out.readUInt16LE(20), 1);
  assert.equal(out.readUInt16LE(22), 2);
  assert.equal(out.readUInt32LE(24), 48000);
  assert.equal(out.readUInt32LE(28), 192000);
  assert.equal(out.readUInt16LE(32), 4);
  assert.equal(out.readUInt16LE(34), 16);
  assert.equal(out.toString('ascii', 36, 40), 'data');
  assert.equal(out.readUInt32LE(40), 16);
  assert.deepEqual(
    Array.from({ length: 8 }, (_, i) => out.readInt16LE(44 + i * 2)),
    [0, 0, 32767, -32767, -8192, 8192, 0, 0],
  );
  assert.equal(channels[0][1], 2);
});

test('a quiet signal stays quiet rather than being normalized to full scale', async () => {
  const out = Buffer.from(
    await audioWav({
      numberOfChannels: 1,
      sampleRate: 44100,
      length: 2,
      getChannelData: () => Float32Array.of(0.25, 0),
    }).arrayBuffer(),
  );
  assert.equal(out.readUInt32LE(24), 44100);
  assert.equal(out.readInt16LE(44), 8192);
  assert.equal(out.readInt16LE(46), 0);
});
