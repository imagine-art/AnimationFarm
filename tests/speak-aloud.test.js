// engine/voice/speak.mjs of the two kits that read film.json. The voice is pretend: it writes down what it was asked
// to say, and answers with one second of sound.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const HAND = path.resolve(import.meta.dirname, '../factory/by-hand');
const KITS = ['math-and-data', 'motion-graphics'];

const VOICE = `import fs from 'node:fs';
export const KokoroTTS = {
  from_pretrained: async () => ({
    generate: async (text) => {
      fs.appendFileSync(process.env.SAID, JSON.stringify(text) + '\\n');
      return { audio: new Float32Array(24000).fill(0.5) };
    },
  }),
};`;

// Out: what the voice was asked to say, and the words of the caption
function speak(t, kit, scene) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aloud '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  };
  put('speak.mjs', fs.readFileSync(path.join(HAND, kit, 'kit/engine/voice/speak.mjs')));
  put('node_modules/kokoro-js/package.json', '{"type":"module","exports":"./index.js"}');
  put('node_modules/kokoro-js/index.js', VOICE);
  put('film/film.json', JSON.stringify({ scenes: [scene] }));
  const run = spawnSync(process.execPath, [path.join(root, 'speak.mjs'), path.join(root, 'film')], {
    encoding: 'utf8',
    env: { ...process.env, SAID: path.join(root, 'said') },
  });
  assert.equal(run.status, 0, run.stderr);
  const timing = JSON.parse(fs.readFileSync(path.join(root, 'film/voice/timing.json'), 'utf8'));
  return {
    said: fs.readFileSync(path.join(root, 'said'), 'utf8').trim().split('\n').map(JSON.parse),
    caption: timing.scenes[0].words.map((w) => w.text).join(' '),
  };
}

for (const kit of KITS) {
  test(`${kit}: "aloud" is read in a scene with one sentence`, (t) => {
    const answer = speak(t, kit, { say: 'We sold *300*.', aloud: 'We sold three hundred.' });
    assert.deepEqual(answer, { said: ['We sold three hundred.'], caption: 'We sold 300.' });
  });

  test(`${kit}: "aloud" is read in a scene with several sentences`, (t) => {
    const answer = speak(t, kit, { say: 'We sold *300*. In 2 days.', aloud: 'We sold three hundred. In two days.' });
    assert.deepEqual(answer, { said: ['We sold three hundred.', 'In two days.'], caption: 'We sold 300. In 2 days.' });
  });

  test(`${kit}: "aloud" with another number of sentences is read in one piece`, (t) => {
    const answer = speak(t, kit, { say: 'We sold 300. In 2 days.', aloud: 'We sold three hundred in two days.' });
    assert.deepEqual(answer, { said: ['We sold three hundred in two days.'], caption: 'We sold 300. In 2 days.' });
  });
}
