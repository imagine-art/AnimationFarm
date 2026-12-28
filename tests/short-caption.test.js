// Captions of the scene kits. The sums and the pictures are pretend, so numpy, pillow and ffmpeg don't have to be installed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const HAND = path.resolve(import.meta.dirname, '../factory/by-hand');
const skip = spawnSync('python3', ['-c', '']).status !== 0 && 'needs python3';

// Runs the whole step and prints what the last ffmpeg call is asked to do.
const RUN = `
import itertools, json, sys
from pathlib import Path
from unittest.mock import MagicMock
for name in ("numpy", "PIL", "sound"):
    sys.modules[name] = MagicMock()
sys.path.insert(0, sys.argv[1])
import finish
finish.np.cumsum = lambda numbers: list(itertools.accumulate(numbers))
finish.shutil.which = lambda name: name
finish.window = lambda *_: (0, 0, 1080, 1920)
finish.make_shot = lambda *_: None
finish.draw_captions = lambda film, captions, *_: [f"caption-{i + 1}.png" for i in range(len(captions))]
finish.mix = lambda *_: "raw.wav"
finish.loudness = lambda *_: "anull"
def run(args):
    print("ARGS " + json.dumps([str(a) for a in args]))
    sys.exit()
finish.run = run
sys.argv = ["finish.py", sys.argv[2]]
finish.main()
`;

for (const kit of ['anime-scene', 'cinematic-scene']) {
  function finish(t, words) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'captions-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const film = path.join(folder, 'film.json');
    const shots = [
      { clip: 'a.mp4', seconds: 2 },
      { clip: 'b.mp4', seconds: 2 },
    ];
    fs.writeFileSync(film, JSON.stringify({ shots, words }));
    const run = spawnSync('python3', ['-B', '-c', RUN, path.join(HAND, kit, 'kit/tools'), film], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const args = JSON.parse(run.stdout.match(/^ARGS (.*)$/m)[1]);
    const after = (flag) => args.flatMap((arg, i) => (args[i - 1] === flag ? [arg] : []));
    const inputs = after('-i');
    return {
      notes: run.stdout,
      captions: inputs.filter((name) => name.startsWith('caption-')),
      lengths: after('-t').slice(0, -1).map(Number),
      fades: [...after('-filter_complex')[0].matchAll(/alpha=1,fade=out:st=([-\d.]+):d=([\d.]+):alpha=1/g)].map((m) => [
        Number(m[1]),
        Number(m[2]),
      ]),
      graph: after('-filter_complex')[0],
      sound: inputs[parseInt(after('-map')[1], 10)],
    };
  }
  const word = (text, start, end, shot = 1) => ({ text, start, end, shot });

  test(`${kit}: a caption that starts after its shot has ended is left out, with a note`, { skip }, (t) => {
    const made = finish(t, [word('In time', 0.3, 1.5), word('Too late', 2.1, 2.9), word('The end', 2.4, 3.4, 2)]);
    assert.deepEqual(made.captions, ['caption-1.png', 'caption-3.png']);
    assert.match(made.notes, /"Too late" starts after its shot has ended/);
    assert.doesNotMatch(made.notes, /"In time"|"The end"/);
    assert.match(made.graph, /\[3:v\]format=rgba/, 'the third caption is the fourth input now');
    assert.equal(made.sound, 'raw.wav');
  });

  test(`${kit}: a caption that is on screen for a moment still fades in time`, { skip }, (t) => {
    const made = finish(t, [word('Hardly there', 1.8, 2.4)]);
    assert.deepEqual(made.captions, ['caption-1.png']);
    assert.match(made.notes, /too short to read/);
    assert.ok(made.lengths[0] > 0.1 && made.lengths[0] < 0.25, String(made.lengths[0]));
    const [[start, long]] = made.fades;
    assert.ok(start >= 0, `the fade starts at ${start}`);
    assert.ok(Math.abs(start + long - made.lengths[0]) < 0.002);
  });

  test(`${kit}: captions with enough time keep their fades`, { skip }, (t) => {
    const made = finish(t, [word('First', 0.3, 0.9), word('Second', 2.4, 3.4, 2)]);
    assert.deepEqual(made.captions, ['caption-1.png', 'caption-2.png']);
    assert.deepEqual(
      made.fades.map(([, long]) => long),
      [0.25, 0.25],
    );
    assert.match(made.graph, /fade=in:st=0:d=0\.220?:alpha=1/);
  });
}
