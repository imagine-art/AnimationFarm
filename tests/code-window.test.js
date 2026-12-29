// The code window of the pixel game kit. The picture is pretend: the test reads what is written on it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const ASCII = path.resolve(import.meta.dirname, '../factory/by-hand/pixel-game-explainer/kit/engine/ascii');
const skip = spawnSync('python3', ['-c', '']).status !== 0 && 'needs python3';

const RUN = `
import json, sys
from unittest.mock import MagicMock
for name in ("numpy", "PIL"):
    sys.modules[name] = MagicMock()
sys.path.insert(0, sys.argv[1])
import ascii_video as video
rows = [list(" " * 90) for _ in range(20)]
class Draw:
    def textlength(self, *a, **k):
        return 1
    def text(self, at, text, anchor=None, **k):
        if anchor:  # the number of the line
            return
        for i, letter in enumerate(text):
            rows[int(at[1])][int(at[0]) + i] = letter
video.ImageDraw.Draw = lambda im: Draw()
video.code_strip(sys.argv[2], line=1, left=0)
print(json.dumps(["".join(row).rstrip() for row in rows]))
`;

test('every letter of the scene file is written in the code window', { skip }, (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'code-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'scene.py');
  const code = [
    '# rain',
    "x = f'drops {1 + 1} dry'",
    "y = 'plain text'",
    'z = f"{x!r:>8} of {{all}} {y:.2f}"',
    'w = f"""two',
    '  rows {x}',
    '"""',
    'print(x, rf"\\d{y}")',
  ];
  fs.writeFileSync(file, code.join('\n') + '\n');
  const run = spawnSync('python3', ['-B', '-c', RUN, ASCII, file], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout).slice(0, code.length), code);
});
