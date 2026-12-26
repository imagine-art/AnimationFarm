// engine/voice/own-voice.mjs of the kits that take a person's own recording. ffmpeg is pretend: what it "hears" is
// two tones of one second with a second of silence between them, so the test says where every word has to be.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const HAND = path.resolve(import.meta.dirname, '../factory/by-hand');
const KITS = ['cartoon-street-explainer', 'paper-cutout-explainer', 'stickman-sketch-explainer'];
const FFMPEG = `#!${process.execPath}
const fs = require('node:fs');
const out = process.argv.at(-1);
if (out !== '-') fs.writeFileSync(out, '');
else {
  const rate = 16000;
  const pcm = Int16Array.from({ length: 3 * rate }, (_, i) =>
    i >= rate && i < 2 * rate ? 0 : Math.round(8000 * Math.sin((2 * Math.PI * 200 * i) / rate)),
  );
  process.stdout.write(Buffer.from(pcm.buffer));
}
`;

// Out: the timing.json that the script writes for a video with this one line
function timingOf(t, kit, say) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own voice '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'ffmpeg'), FFMPEG, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'script.json'), JSON.stringify({ lines: [{ say }] }));
  const script = path.join(HAND, kit, 'kit/engine/voice/own-voice.mjs');
  const run = spawnSync(process.execPath, [script, dir, path.join(dir, 'mine.wav')], {
    env: { ...process.env, PATH: dir },
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(fs.readFileSync(path.join(dir, 'timing.json'), 'utf8'));
}

for (const kit of KITS)
  for (const [language, say] of [
    ['English', 'aa bb. cc dd.'],
    ['Hindi', 'घर चलो। अब सोओ।'],
    ['Hindi with a double danda', 'घर चलो॥ अब सोओ॥'],
    ['Urdu', 'گھر چلو۔ اب سوو۔'],
  ])
    test(`${kit}: a ${language} sentence ends at the pause`, { skip: process.platform === 'win32' }, (t) => {
      const [, second, third] = timingOf(t, kit, say).words;
      assert.ok(Math.abs(second.end - 1) < 0.05, `the first sentence ends at ${second.end} s`);
      assert.ok(Math.abs(third.start - 2) < 0.05, `the second sentence starts at ${third.start} s`);
    });
