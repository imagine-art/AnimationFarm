// The person's own recording: where each line starts in it. Made-up sound, plain numbers, no browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cutRecording, level, ownAudioFile } from '../src/modules/voice/own-audio.js';

const RATE = 8000;
// sound(['quiet', 0.5], ['tone', 2]) puts the parts after each other.
function sound(...parts) {
  const all = parts.flatMap(([kind, seconds, size = 0.3]) =>
    Array.from({ length: Math.round(seconds * RATE) }, (_, i) =>
      kind === 'tone' ? size * Math.sin((2 * Math.PI * 200 * i) / RATE) : 0,
    ),
  );
  return Float32Array.from(all);
}
const cut = (samples, lines) => cutRecording({ samples, rate: RATE, lines });
const seconds = (pieces) => pieces.map(({ from, to }) => [from / RATE, to / RATE]);
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not near ${b}`);
const THREE = ['The cat sleeps all day.', 'The dog runs home.', 'The bird sings a long song.'];

test('three tones with pauses are cut inside the pauses', () => {
  const pieces = cut(sound(['tone', 2], ['quiet', 0.4], ['tone', 1.3], ['quiet', 0.4], ['tone', 2.2]), THREE);
  const [first, second, third] = seconds(pieces);
  assert.equal(pieces.length, 3);
  near(first[1], 2.2, 0.03, 'the middle of the first pause');
  near(second[1], 3.9, 0.03, 'the middle of the second pause');
  assert.equal(first[1], second[0]);
  assert.equal(second[1], third[0]);
});

test('one tone without pauses is cut in proportion to the text', () => {
  const lines = ['a'.repeat(10), 'b'.repeat(30), 'c'.repeat(20)];
  const [first, second, third] = seconds(cut(sound(['tone', 6]), lines));
  near(first[1], 1, 0.03, 'the first line');
  near(second[1], 4, 0.03, 'the second line');
  near(third[1], 6, 0.03, 'the last line');
});

test('silence before and after is cut off, and nothing else is', () => {
  const pieces = seconds(cut(sound(['quiet', 1.5], ['tone', 2], ['quiet', 0.4], ['tone', 2], ['quiet', 2]), THREE));
  near(pieces[0][0], 1.5, 0.06, 'the start');
  near(pieces.at(-1)[1], 5.9, 0.09, 'the end');
});

test('a pause is used only when it is long enough and close enough', () => {
  const lines = ['a'.repeat(20), 'b'.repeat(20)];
  const [breath] = seconds(cut(sound(['tone', 2.6], ['quiet', 0.12], ['tone', 3.28]), lines));
  near(breath[1], 3, 0.03, 'a breath of 0.12 seconds is no pause');
  const [far] = seconds(cut(sound(['tone', 2], ['quiet', 0.4], ['tone', 7.6]), lines));
  near(far[1], 5.2, 0.03, 'a pause far from half of the talking belongs to something else');
});

test('the captions stay with the voice and not with the pauses', () => {
  const [first, second] = cut(sound(['tone', 2], ['quiet', 2], ['tone', 2]), [
    'One two three four.',
    'Five six  seven.',
  ]);
  assert.deepEqual(
    second.words.map((w) => w.text),
    ['Five', 'six', 'seven.'],
  );
  near(first.words[0].start, 0, 0.03, 'the first word');
  near(first.words.at(-1).end, 2, 0.05, 'the last word ends with the voice');
  near(second.from / RATE + second.words[0].start, 4, 0.05, 'the next line starts with the voice');
  for (const { words } of [first, second])
    for (const [i, w] of words.entries()) assert.ok(w.end > w.start && w.start >= (words[i - 1]?.end ?? 0) - 1e-9);
});

// A long reading that slows down halfway, so guesses from the whole text drift away from the right pauses.
test('thirty sentences read at an uneven speed are all found', () => {
  const lines = Array.from({ length: 30 }, (_, i) => 'x'.repeat(30 + ((i * 17) % 40)));
  const parts = [];
  const pauses = [];
  let at = 0;
  for (const [i, line] of lines.entries()) {
    const long = (line.length / 15) * (i < 12 ? 0.8 : 1.2);
    parts.push(['tone', long], ['quiet', 0.5]);
    pauses.push([at + long, at + long + 0.5]);
    at += long + 0.5;
  }
  for (const [i, [, to]] of seconds(cut(sound(...parts), lines))
    .slice(0, -1)
    .entries())
    assert.ok(to > pauses[i][0] && to < pauses[i][1], `line ${i + 1} ends at ${to}, its pause is at ${pauses[i]}`);
});

test('a sentence that runs into the next one moves only its own cut', () => {
  const lines = ['x'.repeat(30), 'x'.repeat(45), 'x'.repeat(30), 'x'.repeat(60), 'x'.repeat(30)];
  const quiet = ['quiet', 0.5];
  const pieces = seconds(
    cut(sound(['tone', 2], quiet, ['tone', 3], ['tone', 2], quiet, ['tone', 4], quiet, ['tone', 2]), lines),
  );
  for (const [i, end] of [2.25, 5.5, 7.75, 12.25].entries()) near(pieces[i][1], end, 0.05, `line ${i + 1}`);
});

test('pauses are found in a noisy room too', () => {
  const samples = sound(['quiet', 0.6], ['tone', 2], ['quiet', 0.5], ['tone', 1.3], ['quiet', 0.5], ['tone', 2.2]);
  let seed = 7;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const pieces = seconds(
    cut(
      samples.map((v) => v + noise() * 0.05),
      THREE,
    ),
  ); // about -37 dBFS
  near(pieces[0][1], 2.85, 0.1, 'the first pause');
  near(pieces[1][1], 4.65, 0.1, 'the second pause');
});

test('the whole recording is used when the script is much shorter', () => {
  const pieces = seconds(cut(sound(['tone', 60]), ['Hello there.', 'Bye.']));
  assert.equal(pieces.length, 2);
  near(pieces[0][0], 0, 0.03, 'the start');
  near(pieces[1][1], 60, 0.03, 'the end');
});

test('a recording that is too short for the script holds only the first lines', () => {
  const lines = Array.from({ length: 20 }, () => 'This is a line with about fifty letters in it, yes.');
  const pieces = cut(sound(['tone', 7]), lines);
  assert.ok(pieces.length >= 1 && pieces.length <= 3, `${pieces.length} lines in 7 seconds`);
  near(pieces.at(-1).to / RATE, 7, 0.03, 'the end');
});

test('silence, one click and one word do not break it', () => {
  for (const samples of [new Float32Array(RATE), new Float32Array(3), sound(['tone', 0.01]), sound(['tone', 0.3])])
    for (const lines of [['Hi'], THREE]) {
      const pieces = cut(samples, lines);
      assert.ok(pieces.length >= 1);
      for (const p of pieces) {
        assert.ok(p.to > p.from && p.from >= 0 && p.to <= samples.length, JSON.stringify(p));
        assert.ok(p.words.every((w) => Number.isFinite(w.start) && Number.isFinite(w.end)));
      }
    }
});

test('a quiet recording becomes as loud as the built-in voice, and silence stays silence', () => {
  const top = (samples) => samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const quiet = sound(['tone', 1, 0.01], ['quiet', 0.5], ['tone', 1, 0.01]);
  level(quiet, RATE);
  near(top(quiet), 0.28, 0.03, 'the top of a quiet tone');
  const loud = sound(['tone', 1, 0.95]);
  level(loud, RATE);
  near(top(loud), 0.28, 0.03, 'the top of a loud tone');
  const nothing = new Float32Array(RATE);
  level(nothing, RATE);
  assert.equal(top(nothing), 0);
});

test('a microphone take can be stored as a local WAV file for draft recovery', async () => {
  const audio = {
    sampleRate: RATE,
    getChannelData: () => Float32Array.from([-1, -0.5, 0, 0.5, 1]),
  };
  const file = ownAudioFile(audio);
  const bytes = new DataView(await file.arrayBuffer());
  assert.equal(file.name, 'recording.wav');
  assert.equal(file.type, 'audio/wav');
  assert.equal(bytes.getUint32(24, true), RATE);
  assert.equal(bytes.getUint32(40, true), 10);
  assert.equal(bytes.getInt16(44, true), -32767);
  assert.equal(bytes.getInt16(52, true), 32767);
});
