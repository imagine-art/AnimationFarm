// engine/studio/make.mjs of the two 3D kits. The voice, the browser and ffmpeg are pretend: a shot lasts one second
// for every word, and a frame holds the number of the run that drew it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const HAND = path.resolve(import.meta.dirname, '../factory/by-hand');
const KITS = ['3d-explainer', 'toy-world-explainer'];

const MASTER = path.resolve(import.meta.dirname, '../factory/shared/explainer-engine/core/audio');
const MIX = `
import sys
from unittest.mock import MagicMock
for name in ("numpy", "scipy", "synth_audio"):
    sys.modules[name] = MagicMock()
sys.path.insert(0, sys.argv.pop(1))
import mix_master
mix_master.build_master_mix = lambda **options: print("offset", options["voice_offset"]) or {}
mix_master.main()
`;

const PYTHON = `#!${process.execPath}
const fs = require('node:fs');
const [script, project, flag] = process.argv.slice(2);
if (script.endsWith('mix_master.py')) fs.writeFileSync(process.env.MIX, JSON.stringify(process.argv.slice(3)));
if (script.endsWith('voice.py')) {
  const story = JSON.parse(fs.readFileSync(project + '/story.json', 'utf8'));
  let at = 0;
  const shots = story.shots.map(({ say }) => {
    const words = say.trim().split(/\\s+/).map((text, i) => ({ text, start: at + i, end: at + i + 1 }));
    return { start: at, end: (at += words.length), words };
  });
  fs.writeFileSync(project + '/voice.wav', flag === '--own' ? 'own' : 'made');
  fs.writeFileSync(project + '/timing.json', JSON.stringify({ duration: at, shots }));
}
`;
const SERVER = `export const startStaticServer = async () => ({ baseUrl: '', close() {} });`;
const BROWSER = `import fs from 'node:fs';
const page = {
  on() {},
  goto() {},
  evaluate: async () => true,
  screenshot: async ({ path }) => fs.writeFileSync(path, process.env.RUN),
};
export const launchHeadlessBrowser = async () => ({ newPage: async () => page, close() {} });`;

// Out: ways to change the story, to run make.mjs, and to see which run drew each frame
function project(t, kit, says) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio make '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text, { mode: 0o755 });
  };
  put('package.json', '{"type":"module"}');
  put('engine/studio/make.mjs', fs.readFileSync(path.join(HAND, kit, 'kit/engine/studio/make.mjs')));
  put('engine/core/render/server.mjs', SERVER);
  put('engine/core/render/browser.mjs', BROWSER);
  put('bin/package.json', '{"type":"commonjs"}');
  put('bin/python', PYTHON);
  put('bin/ffmpeg', `#!${process.execPath}\n`);
  const write = (...lines) =>
    put('film/story.json', JSON.stringify({ id: 'film', fps: 1, shots: lines.map((say, i) => ({ id: `s${i}`, say })) }));
  write(...says);
  let count = 0;
  const run = (...flags) =>
    spawnSync(process.execPath, [path.join(root, 'engine/studio/make.mjs'), path.join(root, 'film'), ...flags], {
      encoding: 'utf8',
      env: {
        ...process.env,
        RUN: String(++count),
        PYTHON: path.join(root, 'bin/python'),
        MIX: path.join(root, 'film/mix.json'),
        PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`,
      },
    });
  const read = (name) => fs.readFileSync(path.join(root, 'film', name), 'utf8');
  const frames = () => {
    const dir = path.join(root, 'film/out/frames');
    return fs.readdirSync(dir).map((name) => fs.readFileSync(path.join(dir, name), 'utf8'));
  };
  return { write, run, read, frames };
}

test('the mixer takes the start of the voice from the command line', (t) => {
  if (spawnSync('python3', ['-c', '']).status !== 0) return t.skip('needs python3');
  const offset = (...options) => {
    const args = ['-B', '-c', MIX, MASTER, '--duration', '4', '--voice', 'voice.wav', '--out', 'mix.wav', ...options];
    const { stdout, stderr } = spawnSync('python3', args, { encoding: 'utf8' });
    assert.match(stdout, /offset/, stderr);
    return Number(stdout.match(/offset ([\d.]+)/)[1]);
  };
  assert.equal(offset('--voice-offset', '0'), 0);
  assert.equal(offset(), 0.25, 'films that count on the pause keep it');
});

for (const kit of KITS) {
  const posix = { skip: process.platform === 'win32' };

  test(`${kit}: finished frames are drawn again when the words change`, posix, (t) => {
    const { write, run, frames } = project(t, kit, ['one two', 'three']);
    assert.equal(run().status, 0);
    assert.equal(run().status, 0);
    assert.deepEqual(frames(), ['1', '1', '1'], 'nothing changed, so every frame is kept');

    write('one two and more', 'three');
    assert.equal(run().status, 0);
    assert.deepEqual(frames(), ['3', '3', '3', '3', '3']);
  });

  test(`${kit}: extra spaces in a line do not replace your own recordings`, posix, (t) => {
    const { run, read } = project(t, kit, ['one  two ', 'three']);
    assert.equal(run('--own').status, 0);
    assert.equal(run().status, 0);
    assert.equal(read('voice.wav'), 'own');
  });

  test(`${kit}: the voice starts where the pictures expect it`, posix, (t) => {
    const { run, read } = project(t, kit, ['one two']);
    assert.equal(run().status, 0);
    const mix = JSON.parse(read('mix.json'));
    // timing.json counts from the first moment of voice.wav. Any other start would move the voice behind the pictures.
    assert.equal(mix[mix.indexOf('--voice-offset') + 1], '0');
    assert.match(mix[mix.indexOf('--voice') + 1], /voice\.wav$/);
  });

  test(`${kit}: a shot name that is not in the story is refused`, posix, (t) => {
    const { run } = project(t, kit, ['one two']);
    assert.equal(run().status, 0);
    const wrong = run('--shot', 'town');
    assert.equal(wrong.status, 1);
    assert.match(wrong.stderr, /no shot "town".*s0/);
  });
}
