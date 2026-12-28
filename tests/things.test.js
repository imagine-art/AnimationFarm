// engine/lib/things.js of the kits whose scenes say only what changes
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

const SHAPES = { circle: { start: { size: 1 } } };
const film = (scenes) => ({ scenes: scenes.map((scene) => ({ say: 'One.', ...scene })) });
const timing = (count) => ({
  duration: count * 2,
  scenes: Array.from({ length: count }, (_, i) => ({
    start: i * 2,
    end: i * 2 + 1.5,
    words: [{ text: 'One.', start: i * 2, end: i * 2 + 1 }],
  })),
});

for (const kit of ['motion-graphics', 'math-and-data']) {
  // Out: the things that can be seen near the end of each scene
  async function seen(t, scenes) {
    const { planScenes, planThings } = await open(t, kit, 'things.js');
    const at = planThings(planScenes(film(scenes), timing(scenes.length)), SHAPES);
    return scenes.map((_, i) => at(i * 2 + 1.9).things.map(({ id, alpha, size }) => [id, alpha, size]));
  }
  const dot = { id: 'dot', shape: 'circle' };

  for (const [how, away] of [
    ['hide', { hide: ['dot'] }],
    ['clear', { clear: true }],
  ])
    test(`${kit}: a thing that was taken away with "${how}" comes back when a scene names it again`, async (t) => {
      const scenes = await seen(t, [{ draw: [dot] }, away, {}, { draw: [{ id: 'dot', size: 2 }] }, {}]);
      assert.deepEqual(scenes, [[['dot', 1, 1]], [], [], [['dot', 1, 2]], [['dot', 1, 2]]]);
    });

  test(`${kit}: a scene that gives its own "alpha" keeps it`, async (t) => {
    const scenes = await seen(t, [{ draw: [dot] }, { hide: ['dot'] }, { draw: [{ id: 'dot', alpha: 0.4 }] }]);
    assert.equal(scenes[2][0][1], 0.4);
    const faint = await seen(t, [
      { draw: [dot] },
      { draw: [{ id: 'dot', alpha: 0.4 }] },
      { draw: [{ id: 'dot', size: 2 }] },
    ]);
    assert.equal(faint[2][0][1], 0.4, 'it was faint, not hidden, so it stays faint');
  });
}
