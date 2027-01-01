// The choices for captions: what a link may hold, and colours that can be read in every look.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  CAPTION_CHOICES,
  CAPTION_PRESETS,
  captionChanges,
  captionStyle,
  contrast,
  dress,
} from '../src/modules/draw/caption-style.js';
import { groupOf } from '../src/modules/draw/captions.js';

// draw/index.js needs a browser, so its table of looks is read as text.
const source = fs.readFileSync(new URL('../src/modules/draw/index.js', import.meta.url), 'utf8');
const table = source.match(/export const STYLES = (\{[\s\S]*?\n\});/)[1];
const STYLES = new Function('CHALKS', `return ${table}`)([]);
const every = Object.entries(CAPTION_CHOICES).reduce(
  (list, [key, names]) => list.flatMap((choice) => names.map((name) => ({ ...choice, [key]: name }))),
  [{}],
);

test('without a choice, captions follow the look as before', () => {
  assert.equal(Object.keys(STYLES).length, 9);
  for (const [look, style] of Object.entries(STYLES)) {
    const { size, text, hot, outline, box, dim, bottom, marker, grow, single, capitals } = dress(style);
    assert.deepEqual([size, text, hot], [style.capSize, style.cap, style.capHot], look);
    assert.deepEqual([outline, dim], style.drawn ? [undefined, true] : [style.ink, false], look);
    assert.deepEqual([box, bottom, marker], [undefined, false, undefined], look);
    assert.deepEqual([grow, single, capitals], [0, false, false], look);
  }
});

test('part of a choice is filled in, and something unknown is refused', () => {
  assert.deepEqual(captionStyle({ size: 'large' }), {
    position: 'top',
    size: 'large',
    colour: 'style',
    background: 'none',
    effect: 'normal',
    letters: 'normal',
  });
  for (const wrong of [{ size: 'huge' }, { font: 'large' }, { constructor: 'top' }, { position: 'large' }])
    assert.equal(captionStyle(wrong), null, JSON.stringify(wrong));
});

test('only what differs from the look goes into a link, and it comes back whole', () => {
  assert.equal(captionChanges(captionStyle()), undefined);
  assert.equal(captionChanges(false), undefined);
  assert.equal(every.length, 2 * 3 * 6 * 3 * 4 * 2);
  for (const choice of every) assert.deepEqual(captionStyle(captionChanges(choice)), choice);
});

test('every chosen colour and every box can be read in every look', () => {
  for (const [look, style] of Object.entries(STYLES))
    for (const choice of every) {
      const { text, hot, outline, box, marker } = dress(style, choice);
      const behind = box ?? outline ?? style.bg;
      const name = `${look} ${JSON.stringify(choice)}`;
      assert.ok(contrast(text, behind) >= 4.5, `the words in ${name}`);
      if (choice.colour !== 'style' || box || marker)
        assert.ok(contrast(hot, marker ?? behind) >= 4.5, `the spoken word in ${name}`);
    }
});

test('ready-made styles are whole choices, and no two are the same', () => {
  for (const { label, choice } of CAPTION_PRESETS) assert.deepEqual(captionStyle(choice), choice, label);
  assert.deepEqual(CAPTION_PRESETS[0].choice, captionStyle());
  assert.equal(new Set(CAPTION_PRESETS.map(({ choice }) => JSON.stringify(choice))).size, CAPTION_PRESETS.length);
  assert.equal(new Set(CAPTION_PRESETS.map(({ label }) => label)).size, CAPTION_PRESETS.length);
});

const timed = (line) => line.split(' ').map((text, i) => ({ text, start: i, end: i + 1 }));
const measure = (text) => [...text].length * 45;

test('one at a time shows each word alone, and the last one stays', () => {
  const words = timed('My dog ran home');
  const at = (local) => groupOf({ words, local, measure, single: true }).lines.map((l) => l.words.map((w) => w.text));
  assert.deepEqual([0.5, 1.5, 2.5, 3.5, 9].map(at), [[['My']], [['dog']], [['ran']], [['home']], [['home']]]);
});

test('a spoken word that grows still fits, and the other words keep their size meanwhile', () => {
  const words = timed('internationally acknowledged characteristics of telecommunications');
  for (const grow of [0, 0.2]) {
    const scales = {};
    for (let i = 0; i < words.length; i++) {
      const { lines, scale } = groupOf({ words, local: i + 0.5, measure, grow });
      for (const line of lines) {
        const lit = line.words.find((w) => w.hot)?.width ?? 0;
        assert.ok((line.width + grow * lit) * scale <= 800.001, `${grow} at word ${i}`);
      }
      const shown = lines.flatMap((l) => l.words.map((w) => w.text)).join(' ');
      assert.equal((scales[shown] ??= scale), scale);
    }
  }
});

test('the menus on the page offer exactly these choices', () => {
  const page = fs.readFileSync(new URL('../editor.html', import.meta.url), 'utf8');
  for (const [key, names] of Object.entries(CAPTION_CHOICES)) {
    const [, menu] = page.match(new RegExp(`<select id="caption-${key}">([\\s\\S]*?)</select>`));
    assert.deepEqual(
      [...menu.matchAll(/value="(\w+)"/g)].map(([, name]) => name),
      names,
      key,
    );
  }
});
