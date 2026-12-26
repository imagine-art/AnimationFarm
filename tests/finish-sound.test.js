// The finishing step of the scene kits must not make a film without a sound that film.json asks for.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const HAND = path.resolve(import.meta.dirname, '../factory/by-hand');
const works = (command, args) => spawnSync(command, args).status === 0;
const skip = !(works('python3', ['-c', '']) && works('ffmpeg', ['-version'])) && 'needs python3 and ffmpeg';

// The test stops before any sum is done, so numpy and pillow don't have to be installed.
const RUN = `
import sys
from pathlib import Path
from unittest.mock import MagicMock
for name in ("numpy", "PIL", "sound"):
    sys.modules[name] = MagicMock()
sys.path.insert(0, sys.argv[1])
import finish
film, folder = sys.argv[2], Path(sys.argv[3])
if film == "file":
    finish.mix({"sound": [{"file": "musik.mp3"}]}, folder, folder, 5)
elif film == "voice":
    finish.mix({"voice": {"file": "my-voice.wav"}}, folder, folder, 5)
else:
    finish.read_sound(folder / "broken.wav")
`;

for (const kit of ['anime-scene', 'cinematic-scene'])
  test(`${kit} stops at a sound that it cannot use`, { skip }, (t) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'finish-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    fs.writeFileSync(path.join(folder, 'broken.wav'), 'not a sound');
    const tools = path.join(HAND, kit, 'kit/tools');
    for (const [film, name] of [
      ['file', 'musik.mp3'],
      ['voice', 'my-voice.wav'],
      ['broken', 'broken.wav'],
    ]) {
      const run = spawnSync('python3', ['-B', '-c', RUN, tools, film, folder], { encoding: 'utf8' });
      assert.notEqual(run.status, 0, `${name} was left out`);
      assert.match(run.stderr, new RegExp(`(cannot read the sound|no voice file).*${name.replace('.', '\\.')}`));
    }
  });
