// tools/prompts.py of the scene kits must say what is missing in prompts.json, not stop at it
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const HAND = path.resolve(import.meta.dirname, '../factory/by-hand');
const skip = spawnSync('python3', ['-c', '']).status !== 0 && 'needs python3';

for (const kit of ['anime-scene', 'cinematic-scene']) {
  function prompts(t, change) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'prompts-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const shot = {
      name: 'walk',
      size: 'wide shot',
      action: 'She walks along the wall.',
      light: 'Low sun from the left.',
      camera: 'The camera does not move.',
      ends: 'she stands at the door.',
      who: ['Mina'],
      seconds: 5,
      ...change,
    };
    const film = { title: 't', style: 'Soft light.', characters: [{ name: 'Mina', sheet: 'A woman in a red coat.' }] };
    const file = path.join(folder, 'prompts.json');
    fs.writeFileSync(file, JSON.stringify({ ...film, shots: [shot] }));
    const run = spawnSync('python3', ['-B', path.join(HAND, kit, 'kit/tools/prompts.py'), file], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    assert.doesNotMatch(run.stderr, /Traceback/);
    return { ...run, text: fs.readFileSync(path.join(folder, 'out/prompts.md'), 'utf8') };
  }

  test(`${kit}: a complete shot has no problems`, { skip }, (t) => {
    const { status, stdout, text } = prompts(t, {});
    assert.equal(status, 0, stdout);
    assert.match(text, /^Wide shot\. A woman in a red coat\. Low sun from the left\./m);
    assert.match(text, /^She walks along the wall\. .* At the end: she stands at the door\.$/m);
  });

  for (const [name, change, problem] of [
    ['no end', { ends: undefined }, /write how the clip ends/],
    ['no camera', { camera: undefined }, /say what the camera does/],
    ['a person without a sheet', { who: ['Mina', 'Tom'] }, /Tom has no character sheet/],
  ])
    test(`${kit}: a shot with ${name} is listed as a problem`, { skip }, (t) => {
      const { status, stdout, text } = prompts(t, change);
      assert.equal(status, 1);
      assert.match(stdout, problem);
      assert.doesNotMatch(text, /None|undefined|At the end: *$/m);
    });
}
