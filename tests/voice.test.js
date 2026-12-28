import assert from 'node:assert/strict';
import test from 'node:test';
import { canRead, speak } from '../src/modules/voice/index.js';
import { mouthOf } from '../src/modules/voice/mouth.js';
import { downloadProgress } from '../src/modules/voice/progress.js';

const builtin = { kind: 'builtin', id: 'af_bella' };

test('editing a script reuses unchanged lines but releases audio that is no longer in it', async (t) => {
  // Pauses are clips too. The browser normally supplies AudioBuffer, even for a pause.
  globalThis.AudioBuffer = class {};
  t.after(() => delete globalThis.AudioBuffer);
  const read = (...lines) => speak({ voice: { kind: 'local', id: 'a' }, lines });
  const [first, second] = await read('...', '!');
  const [kept] = await read('...', '?');
  assert.equal(kept.audio, first.audio);
  const [again] = await read('!');
  assert.notEqual(again.audio, second.audio);
});

test('the built-in voice reads English only, and Voicebox reads anything', () => {
  assert.equal(canRead({ text: 'Why does coffee wake you up?', voice: builtin }), true);
  assert.equal(canRead({ text: 'A café in Zürich. 3 euros!', voice: builtin }), true);
  assert.equal(canRead({ text: 'چائے کیوں؟ یہ اچھی ہے۔', voice: builtin }), false);
  assert.equal(canRead({ text: 'यह चाय है। OK', voice: builtin }), false);
  assert.equal(canRead({ text: 'یہ اچھی ہے۔', voice: { kind: 'local', id: 'x' } }), true);
  assert.equal(canRead({ text: '...', voice: builtin }), true);
  // A language in Latin letters that the planner does not read as English is refused too. The flag defaults to English.
  assert.equal(canRead({ text: 'La miel dura miles de años.', voice: builtin, english: false }), false);
  assert.equal(canRead({ text: 'La miel dura miles de años.', voice: builtin }), true);
});

test('the download goes from 0 to 100% once, also when more files join later', () => {
  const seen = [];
  const report = downloadProgress((k) => seen.push(k));
  // What the voice library sends: totals over all files so far, starting with the small ones.
  report({ loaded: 1e3, total: 4e3 });
  report({ loaded: 4e3, total: 4e3 });
  report({ loaded: 5e4, total: 178e6 });
  report({ loaded: 89e6, total: 178e6 });
  report({ loaded: 89e6, total: 178.5e6 });
  report({ loaded: 178.5e6, total: 178.5e6 });
  assert.ok(Math.abs(seen[1] - 0.5) < 0.01, `half way says ${seen[1]}`);
  assert.equal(seen.at(-1), 1);
  assert.equal(seen.length, 4, 'the small files on their own are not shown');
  for (const [i, k] of seen.entries()) assert.ok(i === 0 || k >= seen[i - 1], 'never goes back');
});

test('the sounds of the voice become an open or a shut mouth', () => {
  const said = {
    visemes: ['PP', 'aa', 'sil', 'U', 'new'],
    vtimes: [100, 160, 400, 500, 600],
    vdurations: [60, 200, 80, 100, 50],
  };
  const mouth = mouthOf(said, 2);
  assert.deepEqual(mouth[0], { start: 2.1, end: 2.16, open: 0 }, 'the lips meet on p');
  assert.equal(mouth[1].open, 1, 'wide on a');
  assert.equal(mouth[2].open, 0, 'shut in a pause');
  assert.ok(mouth[3].open > 0 && mouth[3].open < 0.6, 'small on u');
  assert.ok(mouth[4].open >= 0 && mouth[4].open <= 1, 'a sound we do not know is no problem');
  assert.deepEqual(mouthOf({}, 0), []);
});
