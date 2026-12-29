// core/audio/tts_align.py of the shared engine: where it cuts the captions when there is no voice service
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const AUDIO = path.resolve(import.meta.dirname, '../factory/shared/explainer-engine/core/audio');
const skip = spawnSync('python3', ['-c', '']).status !== 0 && 'needs python3';

const RUN = `
import json, sys
sys.path.insert(0, sys.argv[1])
import tts_align
tts_align.platform.system = lambda: "Linux"
tts_align.subprocess.run = lambda *a, **k: None
print(json.dumps([c["text"] for c in tts_align.fallback_offline_tts(sys.argv[2], "out.wav", "en")[1]]))
`;

for (const [text, cues] of [
  ['It grew 3.5 percent. Then it fell.', ['It grew 3.5 percent', 'Then it fell']],
  ['Read more at imagine.art today.', ['Read more at imagine.art today']],
  ['Wait... What?\nIt works.', ['Wait', 'What?\nIt works']],
  ['咖啡很好。它有3.5克。', ['咖啡很好', '它有3.5克']],
])
  test(`"${text.replace('\n', ' ')}" is cut only at the end of a sentence`, { skip }, () => {
    const run = spawnSync('python3', ['-B', '-c', RUN, AUDIO, text], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONUTF8: '1' },
    });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), cues);
  });
