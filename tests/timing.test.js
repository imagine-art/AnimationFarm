import assert from 'node:assert/strict';
import test from 'node:test';
import { timeLines, trimToLimit } from '../src/modules/timing/index.js';
import { wordsOf } from '../src/modules/plan/lines.js';
import { lufs } from '../src/modules/sound/loudness.js';
import { bounds } from '../src/modules/voice/trim.js';

const clip = (duration, words = []) => ({ audio: { duration }, words });

test('a scene lasts as long as its voice, and the voice gives the word times', () => {
  const said = [
    { text: 'Coffee', start: 0.1, end: 0.5 },
    { text: 'works.', start: 0.6, end: 1.4 },
  ];
  const { scenes, duration } = timeLines({ lines: ['Coffee works.', 'Yes.'], clips: [clip(2, said), clip(0.4)] });
  assert.ok(Math.abs(scenes[0].dur - 2.45) < 1e-9);
  assert.ok(Math.abs(scenes[0].words[1].start - 0.75) < 1e-9);
  assert.equal(scenes[0].words[0].end, scenes[0].words[1].start);
  assert.equal(scenes[1].dur, 1.6);
  assert.equal(scenes[1].start, scenes[0].dur);
  assert.equal(duration, scenes[0].dur + 1.6);
});

test('the mouth moves with the voice, counted from the start of its scene', () => {
  const mouth = [{ start: 0.1, end: 0.3, open: 1 }];
  const { scenes } = timeLines({ lines: ['Yes.', 'No.'], clips: [{ ...clip(0.5), mouth }, clip(0.5)] });
  assert.equal(scenes[0].mouth[0].start, 0.25);
  assert.ok(Math.abs(scenes[0].mouth[0].end - 0.45) < 1e-9);
  assert.equal('mouth' in scenes[1], false, 'a voice that does not say how gives none');
  assert.equal('mouth' in timeLines({ lines: ['Yes.'] }).scenes[0], false);
});

test('when the voice counts words differently, the captions still fill the clip', () => {
  const { scenes } = timeLines({ lines: ['It costs $5 today.'], clips: [clip(3, [{ text: 'It', start: 0, end: 1 }])] });
  assert.equal(scenes[0].words.length, 4);
  assert.ok(Math.abs(scenes[0].words.at(-1).end - 3.15) < 1e-9);
});

test('loudness matches the standard', () => {
  const sine = Float32Array.from(
    { length: 48000 * 5 },
    (_, i) => 10 ** (-23 / 20) * Math.sin((2 * Math.PI * 1000 * i) / 48000),
  );
  assert.ok(Math.abs(lufs([sine, sine]) + 23) < 0.1);
  assert.equal(lufs([new Float32Array(48000), new Float32Array(48000)]), -Infinity);
});

test('silence around the voice is cut, the voice is not', () => {
  const rate = 1000;
  const sound = Float32Array.from({ length: 3000 }, (_, i) => (i >= 1000 && i < 2000 ? 0.3 : 0));
  const [from, to] = bounds(sound, rate);
  assert.ok(from <= 1000 && from >= 940, `starts at ${from}`);
  assert.ok(to >= 2000 && to <= 2080, `ends at ${to}`);
});

test('the parts of one recording follow each other without a gap', () => {
  const part = (duration) => ({ ...clip(duration, [{ text: 'x', start: 0, end: duration }]), joined: true });
  const { scenes, duration } = timeLines({ lines: ['One.', 'Two.', 'Three.'], clips: [part(2), part(0.5), part(3)] });
  assert.ok(Math.abs(duration - 5.95) < 1e-9, `lasts ${duration}`); // room only before the first and after the last
  for (const [i, at] of [0.15, 2.15, 2.65].entries()) assert.ok(Math.abs(scenes[i].speakAt - at) < 1e-9);
  for (const i of [1, 2]) assert.ok(Math.abs(scenes[i].start - scenes[i - 1].start - scenes[i - 1].dur) < 1e-9);
});

test('rebuilding from line lengths keeps a four-second clip from rounding up to five', () => {
  const clips = [3.85, 4].map((duration) => ({ ...clip(duration), joined: true }));
  const { scenes } = timeLines({ lines: ['Go', 'The dog ran.'], clips });
  assert.equal(scenes[0].dur, 4);
  assert.equal(scenes[1].start, 4);
});

test('lines after the end of a recording are shown at the usual speed', () => {
  const lines = ['One.', 'Two words.', 'Three more words.'];
  const { scenes } = timeLines({ lines, clips: [{ ...clip(2, []), joined: true }] });
  const usual = timeLines({ lines }).scenes;
  assert.ok(Math.abs(scenes[0].dur - 2.45) < 1e-9);
  assert.equal(scenes[1].dur, usual[1].dur);
  assert.deepEqual(scenes[2].words, usual[2].words);
});

test('a recording of exactly three minutes uses the whole reel, without extra pauses', () => {
  const clips = [179.8, 0.2].map((duration) => ({ ...clip(duration), joined: true }));
  const { duration, scenes } = timeLines({ lines: ['First.', 'Last.'], clips });
  assert.equal(scenes[0].speakAt, 0);
  assert.equal(scenes[1].speakAt, 179.8);
  assert.equal(duration, 180);
});

test('forty scenes of exactly 4.5 seconds fit without losing the last sentence to rounding', () => {
  const lines = Array(40).fill('The curious little espresso machine suddenly started pouring coffee.');
  const { duration, scenes } = timeLines({ lines });
  assert.deepEqual(trimToLimit({ scenes, seconds: 180 }), { keep: 40, dropped: 0 });
  assert.equal(duration, 180);
});

test('a script without spaces gets a word for each word, so a scene is not stuck at the shortest time', () => {
  const sentence = 'だからエジプトの墓で見つかった古い壺のはちみつも、まだ安全に食べられました。';
  const asOne = timeLines({ lines: [sentence] }).scenes[0]; // the default still treats it as one word
  const byWord = timeLines({ lines: [sentence], toWords: wordsOf }).scenes[0];
  assert.equal(asOne.words.length, 1);
  assert.ok(byWord.words.length > 8, `${byWord.words.length} words`);
  assert.ok(byWord.dur > asOne.dur + 1, `${byWord.dur} vs ${asOne.dur}`);
});

test('a script with spaces is timed exactly as before when word splitting is passed in', () => {
  const lines = ['Coffee works.', 'It really does, every morning.'];
  assert.deepEqual(timeLines({ lines, toWords: wordsOf }), timeLines({ lines }));
});
