// How the scene kits break a caption into rows, with *marked* words
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const HAND = path.resolve(import.meta.dirname, '../factory/by-hand');
const skip = spawnSync('python3', ['-c', '']).status !== 0 && 'needs python3';

const RUN = `
import json, sys
from unittest.mock import MagicMock
for name in ("numpy", "PIL", "sound"):
    sys.modules[name] = MagicMock()
sys.path.insert(0, sys.argv[1])
import finish
font = MagicMock()
font.getlength = len
print(json.dumps([finish.layout(text, font, 1000)[0] for text in json.loads(sys.argv[2])]))
`;

// A word that is drawn in the second colour has a * behind it here
const cases = {
  'but *rest*, sometimes': ['but', 'rest,*', 'sometimes'],
  'We never *sleep*.': ['We', 'never', 'sleep.*'],
  'Say *good night*! Now': ['Say', 'good*', 'night!*', 'Now'],
  'a word (*this* one)': ['a', 'word', '(this*', 'one)'],
  '*one* *two*': ['one*', 'two*'],
  '*one * two': ['one*', 'two'],
  '*All of it*': ['All*', 'of*', 'it*'],
  'nothing marked, here': ['nothing', 'marked,', 'here'],
};

for (const kit of ['anime-scene', 'cinematic-scene'])
  test(`${kit}: a comma stays with the marked word before it`, { skip }, () => {
    const texts = JSON.stringify(Object.keys(cases));
    const run = spawnSync('python3', ['-B', '-c', RUN, path.join(HAND, kit, 'kit/tools'), texts], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const rows = JSON.parse(run.stdout).map((row) => row.map(([word, marked]) => word + (marked ? '*' : '')));
    assert.deepEqual(rows, Object.values(cases));
  });
