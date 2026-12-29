// core/audio/tts_align.py of the shared engine: how it writes Chinese and Japanese captions
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const AUDIO = path.resolve(import.meta.dirname, '../factory/shared/explainer-engine/core/audio');
const skip = spawnSync('python3', ['-c', '']).status !== 0 && 'needs python3';
function python(code, input) {
  const start = 'import json, sys\nsys.path.insert(0, sys.argv[1])\nimport tts_align\n';
  const run = spawnSync('python3', ['-B', '-c', start + code, AUDIO, JSON.stringify(input)], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}

test('the words of a caption get spaces only where the language has them', { skip }, () => {
  const lines = {
    '人工 智能 正在 改变': '人工智能正在改变',
    '今日 は 良い 天気': '今日は良い天気',
    'Coffee wakes you up': 'Coffee wakes you up',
    '使用 GPT 模型': '使用 GPT 模型',
    '커피는 잠을 깨운다': '커피는 잠을 깨운다',
  };
  const code = `
def cues(line):
    words = [{"text": w, "start": i, "end": i + 1} for i, w in enumerate(line.split())]
    return [cue["text"] for cue in tts_align.group_words_to_cues(words)]
print(json.dumps([cues(line) for line in json.loads(sys.argv[2])]))`;
  assert.deepEqual(
    python(code, Object.keys(lines)),
    Object.values(lines).map((line) => [line]),
  );
});

test('the silent track is long enough for Chinese and Japanese', { skip }, () => {
  const code = `
tts_align.platform.system = lambda: "Linux"
tts_align.subprocess.run = lambda *a, **k: None
print(json.dumps([tts_align.fallback_offline_tts(text, "out.wav", "zh")[0] for text in json.loads(sys.argv[2])]))`;
  const texts = ['你好。', '人工智能正在改变世界。'.repeat(12), 'word '.repeat(26).trim()];
  const [short, long, english] = python(code, texts);
  assert.equal(short, 2.5);
  assert.ok(long > 24 && long < 35, `${long} seconds for 132 letters`);
  assert.equal(english, 10, 'English keeps its pace of 2.6 words in a second');
});
