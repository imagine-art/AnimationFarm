// engine/studio of the two 3D kits: "mark", "sfx" and at() name a spoken word, in any language.
// Three.js, the stage, the browser and ffmpeg are pretend.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const HAND = path.resolve(import.meta.dirname, '../factory/by-hand');
const KITS = ['3d-explainer', 'toy-world-explainer'];

// How the word is written in the line, and how story.json or scene.js names it
const WORDS = [
  ['“Für', 'für'],
  ['CAFÉ,', 'café'],
  ['cafe\u0301', 'caf\u00e9'],
  ['мир.', 'Мир'],
  ['नमस्ते', 'नमस्ते'],
  ['it’s', "it's"],
  ["it's", 'it’s'],
  ['world!', 'world'],
  ['‘world’', 'world'],
];

const STUBS = `
class Vec { constructor() { this.isVector3 = true; } copy() { return this; } set() {} distanceTo() { return 1; } }
const THREE = { Vector3: Vec, Scene: class { add() {} updateMatrixWorld() {} },
  PerspectiveCamera: class { position = new Vec(); up = new Vec(); lookAt() {} updateMatrixWorld() {} } };
class ExplainerStage {
  constructor(meta) { this.meta = meta; this.W = 1080; this.H = 1920; globalThis.captions = meta.captions;
    this.ctx = new Proxy({}, { get: () => () => ({ width: 10 }), set: () => true }); }
  drawText() {}
}
class SoftRenderer { studio() { return {}; } place() {} draw() {} }
const LOOKS = {}, noCut = () => {};
`;

function folder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio words '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text, { mode: 0o755 });
  };
  return { root, put };
}

const timing = (said) => ({
  duration: 2,
  shots: [{ start: 0, end: 2, words: ['one', said].map((text, i) => ({ text, start: i, end: i + 1 })) }],
});

for (const kit of KITS) {
  test(`${kit}: "mark" and at() find a word in any language`, async (t) => {
    const { root, put } = folder(t);
    const code = fs.readFileSync(path.join(HAND, kit, 'kit/engine/studio/film.js'), 'utf8');
    put('film.mjs', STUBS + code.replace(/^import .*$/gm, ''));
    const before = ['window', 'document', 'location'].map((name) => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ]);
    t.after(() => {
      for (const [name, was] of before)
        if (was) Object.defineProperty(globalThis, name, was);
        else delete globalThis[name];
      delete globalThis.captions;
    });
    globalThis.window = {};
    globalThis.document = { fonts: { load: async () => {} } };
    globalThis.location = { search: '' };
    const { film } = await import(pathToFileURL(path.join(root, 'film.mjs')));
    for (const [said, named] of WORDS) {
      let heard;
      const frame = ({ at }) => {
        heard = at(named);
        return { from: [0, 0, 1], to: [0, 0, 0] };
      };
      const story = { id: 'film', shots: [{ id: 'a', say: `one ${said}`, mark: [named] }] };
      await film({ story, timing: timing(said), scenes: () => ({ a: { show: [], frame } }) });
      assert.equal(heard, 1, said);
      const marks = globalThis.captions.flatMap((c) => c.words).map((w) => w.mark);
      assert.deepEqual(marks, [false, true], said);
    }
  });

  test(`${kit}: "sfx" finds a word in any language`, { skip: process.platform === 'win32' }, (t) => {
    const { root, put } = folder(t);
    put('package.json', '{"type":"module"}');
    put('engine/studio/make.mjs', fs.readFileSync(path.join(HAND, kit, 'kit/engine/studio/make.mjs')));
    put('engine/core/render/server.mjs', `export const startStaticServer = async () => ({ baseUrl: '', close() {} });`);
    put(
      'engine/core/render/browser.mjs',
      `const page = { on() {}, goto() {}, evaluate: async () => true,
        screenshot: async ({ path }) => (await import('node:fs')).writeFileSync(path, '') };
      export const launchHeadlessBrowser = async () => ({ newPage: async () => page, close() {} });`,
    );
    put('bin/works', `#!${process.execPath}\n`);
    put('bin/ffmpeg', `#!${process.execPath}\n`);
    const run = (said, named) => {
      const story = { id: 'film', fps: 1, shots: [{ id: 'a', say: `one ${said}`, sfx: [['pop', named]] }] };
      put('film/story.json', JSON.stringify(story));
      put('film/timing.json', JSON.stringify(timing(said)));
      return spawnSync(process.execPath, [path.join(root, 'engine/studio/make.mjs'), path.join(root, 'film')], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PYTHON: path.join(root, 'bin/works'),
          PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`,
        },
      });
    };
    for (const [said, named] of WORDS) {
      const made = run(said, named);
      assert.equal(made.status, 0, made.stderr);
      const events = JSON.parse(fs.readFileSync(path.join(root, 'film/out/events.json'), 'utf8'));
      assert.deepEqual(events, [{ t: 0.98, sfx: 'pop', gain: 0.5 }], said);
    }
    assert.match(run('für', 'fr').stderr, /does not say "fr"/);
  });
}
