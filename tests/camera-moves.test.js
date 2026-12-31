// tools/prompts.py of the scene kits counts the camera moves of a shot. "Flowers" and "sunrise" are not moves.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const HAND = path.resolve(import.meta.dirname, '../factory/by-hand');
const skip = spawnSync('python3', ['-c', '']).status !== 0 && 'needs python3';

const RUN = `
import json, sys
sys.path.insert(0, sys.argv[1])
import prompts
shot = {"name": "a", "size": "wide shot", "action": "She waits.", "light": "Low sun.", "ends": "she waits.", "seconds": 5}
found = [prompts.check({"style": "Soft light.", "shots": [{**shot, "camera": c}]}) for c in json.loads(sys.argv[2])]
print(json.dumps(found))
`;

for (const kit of ['anime-scene', 'cinematic-scene']) {
  const check = (cameras) => {
    const run = spawnSync('python3', ['-B', '-c', RUN, path.join(HAND, kit, 'kit/tools'), JSON.stringify(cameras)], {
      encoding: 'utf8',
    });
    assert.equal(run.status, 0, run.stderr);
    return JSON.parse(run.stdout);
  };

  test(`${kit}: a word that only contains a camera move is not a move`, { skip }, () => {
    const one = [
      'Slow push in past the flowers.',
      'A slow pan over the sunflowers.',
      'Static, the sunrise behind her.',
    ];
    assert.deepEqual(check(one), [[], [], []]);
    assert.match(check(['The sunrise behind the flowers.'])[0].join(), /say what the camera does/);
  });

  test(`${kit}: two real camera moves are still found`, { skip }, () => {
    const two = {
      'It pushes in and rises.': 'push in, crane',
      'It pulls back and circles her.': 'pull back, orbit',
      'It follows her, then lowers.': 'track, crane',
      'A crane up with a slow pan.': 'pan, crane',
    };
    const found = check(Object.keys(two));
    for (const [i, moves] of Object.values(two).entries())
      assert.match(found[i].join(), new RegExp(`2 moves \\(${moves}\\)`));
  });
}
