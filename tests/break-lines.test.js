// breakLines in engine/lib/film.js puts the words of a card on one or two lines
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const FACTORY = path.resolve(import.meta.dirname, '../factory');
const CORE = path.join(FACTORY, 'shared/explainer-engine/core');
globalThis.window ??= { location: { search: '' } };

// A kit holds its own files and those of the shared engine. Its pages ask for them as /lib/ and /core/.
async function open(t, kit, name) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const lib = path.join(FACTORY, 'by-hand', kit, 'kit/engine/lib');
  fs.writeFileSync(path.join(folder, 'package.json'), '{"type":"module"}');
  for (const file of ['film.js', 'things.js'])
    fs.writeFileSync(
      path.join(folder, file),
      fs
        .readFileSync(path.join(lib, file), 'utf8')
        .replaceAll("'/core/", `'${pathToFileURL(CORE)}/`)
        .replaceAll("'/lib/", "'./"),
    );
  return import(pathToFileURL(path.join(folder, name)));
}

// Every letter is as wide as half its height
const ctx = { font: '', measureText: (text) => ({ width: (text.length * parseFloat(ctx.font)) / 2 }) };
const words = (text) => text.split(' ').map((word) => ({ text: word }));

for (const kit of ['motion-graphics', 'math-and-data'])
  test(`${kit}: one word that is wider than the picture stays on one line`, async (t) => {
    const { breakLines } = await open(t, kit, 'film.js');
    const lines = (text, width) => breakLines(ctx, words(text), '100px', width, 20).map(({ from, to }) => [from, to]);
    const [line] = breakLines(ctx, words('Internationalization'), '100px', 900, 20);
    assert.deepEqual(line, { from: 0, to: 1, width: 1000 }, 'the caption reads the width to make the letters smaller');
    assert.deepEqual(lines('Short', 900), [[0, 1]]);
    assert.deepEqual(lines('Internationalization matters', 900), [
      [0, 1],
      [1, 2],
    ]);
  });
