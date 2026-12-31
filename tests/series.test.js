// A long script as a series of reels: where it is cut, and that nothing gets lost.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { isDraft } from '../src/modules/drafts/index.js';
import { linesOf, partsOf } from '../src/modules/plan/index.js';
import { fromLink, toLink } from '../src/modules/share/index.js';
import { timeLines } from '../src/modules/timing/index.js';

const secondsOf = (line) => timeLines({ lines: [line] }).duration;
const cut = (script, seconds = 180) => partsOf({ script, seconds, secondsOf });
const linesIn = (parts) => parts.flatMap(({ text }) => linesOf(text));
const sentence = (i) => `This is sentence number ${i} and it says something about cats.`;
const paragraph = (from, count) => Array.from({ length: count }, (_, i) => sentence(from + i)).join(' ');

test('every line is in one part, in the same order, and no part is too long', () => {
  for (const seconds of [60, 90, 180]) {
    const script = Array.from({ length: 30 }, (_, i) => paragraph(i * 7, 1 + (i % 7))).join('\n\n');
    const parts = cut(script, seconds);
    assert.ok(parts.length > 2);
    assert.deepEqual(linesIn(parts), linesOf(script));
    for (const { text, seconds: long } of parts) {
      const { duration, scenes } = timeLines({ lines: linesOf(text) });
      assert.ok(Math.abs(duration - long) < 1e-6);
      assert.ok(duration <= seconds && scenes.length <= 40 && text.length <= 4200);
    }
  }
});

test('there are as few parts as possible, and none is only a leftover', () => {
  const script = paragraph(0, 50);
  const all = timeLines({ lines: linesOf(script) }).duration;
  for (const seconds of [60, 90, 180]) {
    const lengths = cut(script, seconds).map((part) => part.seconds);
    assert.ok(lengths.length <= Math.ceil(all / seconds) + 1);
    assert.ok(Math.max(...lengths) - Math.min(...lengths) < 12, `${seconds}: ${lengths.map(Math.round)}`);
  }
});

test('a cut waits for the end of a paragraph when one is near', () => {
  const script = [paragraph(0, 11), paragraph(11, 13), paragraph(24, 12)].join('\n\n');
  assert.deepEqual(
    cut(script, 70).map(({ text }) => text),
    script.split('\n\n'),
  );
});

test('a short script is one part, exactly as long as its reel', () => {
  const [part, ...more] = cut('Coffee has a fake key. It jams the lock.');
  assert.equal(more.length, 0);
  assert.equal(part.text, 'Coffee has a fake key. It jams the lock.');
});

test('many short lines are cut before a scene has to hold two of them', () => {
  const parts = cut(Array.from({ length: 100 }, (_, i) => `Step ${i}.`).join('\n'), 180);
  assert.equal(linesIn(parts).length, 100);
  assert.ok(parts.every(({ text }) => linesOf(text).length <= 40));
});

test('each part reads as the same lines again, also with lists, initials, long words and other alphabets', () => {
  const hard = JSON.parse(fs.readFileSync(new URL('./sentences.json', import.meta.url)));
  const texts = [...JSON.stringify(hard).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(([quoted]) => JSON.parse(quoted));
  const more = [
    '1. Wake up.\n2. Go. Now.\n3. Rest',
    'a'.repeat(900),
    '猫は寝る。犬は走る。'.repeat(80),
    'One, two; '.repeat(90),
  ];
  for (const script of [...texts, ...more, texts.join('\n\n'), texts.join('\n'), texts.join(' ')]) {
    if (!script.trim()) continue;
    for (const seconds of [10, 60])
      assert.deepEqual(linesIn(cut(script, seconds)), linesOf(script), script.slice(0, 80));
  }
});

test('a very long script is cut quickly', () => {
  const began = performance.now();
  const parts = cut(paragraph(0, 1500), 60);
  assert.ok(parts.length > 60);
  assert.ok(performance.now() - began < 1000);
});

test('a link can say which part a reel is, and refuses a part that cannot be', async () => {
  const link = { script: 'Hello.', look: 'paper', swaps: [] };
  assert.deepEqual(await fromLink(await toLink({ ...link, part: [2, 3] })), { ...link, part: [2, 3] });
  assert.equal('part' in (await fromLink(await toLink(link))), false);
  for (const part of [[0, 3], [4, 3], [1, 1], [1, 1000], [1.5, 3], ['1', 3], [1], [1, 2, 3], 'x', null])
    assert.equal(await fromLink(await toLink({ ...link, part })), null, JSON.stringify(part));
});

test('a draft keeps the series and the picture changes of each part', () => {
  const draft = { version: 1, script: 'Hello.', look: null, mood: 'auto', from: null, swaps: [], endLine: true };
  const series = { seconds: 60, part: 1, shown: true, swaps: [[[0, 0, 'cat']], []] };
  assert.equal(isDraft(draft), true);
  assert.equal(isDraft({ ...draft, series }), true);
  for (const change of [
    { seconds: 'x' },
    { part: -1 },
    { shown: 1 },
    { swaps: [[[0, 5, 'cat']]] },
    { swaps: [[[0, 0, 'own-1']]] },
  ])
    assert.equal(isDraft({ ...draft, series: { ...series, ...change } }), false);
});
