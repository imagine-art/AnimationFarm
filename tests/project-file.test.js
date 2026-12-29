import assert from 'node:assert/strict';
import test from 'node:test';
import { packProject, unpackProject } from '../src/ui/project-file.js';

const work = {
  script: 'Dog.',
  look: 'paper',
  mood: 'auto',
  voice: '',
  captions: false,
  endLine: true,
  scenes: [{ line: 'Dog.', icons: ['dog'] }],
};
const known = (name) => name === 'dog';

test('a project keeps only editor fields and rejects a truncated file', async () => {
  const file = await packProject({ ...work, apiKey: 'private', job: 'paid' }, []);
  const { work: restored } = await unpackProject(file, known);
  assert.deepEqual(restored.scenes, work.scenes);
  assert.equal(restored.captions, false);
  assert.equal(restored.apiKey, undefined);
  assert.equal(restored.job, undefined);
  await assert.rejects(unpackProject(file.slice(0, -1), known));
  await assert.rejects(unpackProject(file, () => false));
});

test('a picture, recording and stereo track survive a file round trip', async (t) => {
  class BufferForTest {
    constructor({ numberOfChannels, length, sampleRate }) {
      Object.assign(this, { numberOfChannels, length, sampleRate });
      this.planes = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    }
    getChannelData(c) {
      return this.planes[c];
    }
    copyToChannel(data, c) {
      this.planes[c].set(data);
    }
  }
  const previous = globalThis.AudioBuffer;
  globalThis.AudioBuffer = BufferForTest;
  t.after(() => {
    if (previous) globalThis.AudioBuffer = previous;
    else delete globalThis.AudioBuffer;
  });
  function track(numberOfChannels) {
    const audio = new AudioBuffer({ numberOfChannels, length: 4, sampleRate: 48000 });
    audio.getChannelData(numberOfChannels - 1)[2] = 0.25;
    return { name: 'track', audio };
  }
  const png = new Blob([
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  ]);
  const pictures = new Map([['own-1', { title: 'a.png', image: { convertToBlob: async () => png } }]]);
  const file = await packProject(
    { ...work, mood: 'own', voice: 'own', scenes: [{ line: 'Dog.', icons: ['own-1'] }] },
    pictures,
    track(1),
    track(2),
  );
  const result = await unpackProject(file, known);
  assert.deepEqual(await result.images.get('own-1').arrayBuffer(), await png.arrayBuffer());
  assert.equal(result.music.audio.getChannelData(1)[2], 0.25);
  assert.equal(result.narration.audio.getChannelData(0)[2], 0.25);
  await assert.rejects(unpackProject(file.slice(0, -1), known));
});
