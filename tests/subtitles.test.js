import assert from 'node:assert/strict';
import test from 'node:test';
import { subtitles } from '../src/modules/save/subtitles.js';
import { timeLines } from '../src/modules/timing/index.js';

test('SRT follows the final scene cuts and the recorded word times, using the original script', () => {
  const board = timeLines({
    lines: ['Why?', 'A tiny octopus has three hearts!'],
    clips: [
      { audio: { duration: 2 } },
      { audio: { duration: 3 }, words: [0, 0.1, 0.3, 1.9, 2.2, 2.5].map((start) => ({ start, text: 'ignored' })) },
    ],
  });
  // The second scene starts at 2.45 s. Its fourth word starts 1.9 s after the 0.15 s lead.
  assert.equal(
    subtitles(board),
    '1\n00:00:00,000 --> 00:00:02,450\nWhy?\n\n' +
      '2\n00:00:02,450 --> 00:00:04,500\nA tiny octopus\n\n' +
      '3\n00:00:04,500 --> 00:00:05,900\nhas three hearts!\n\n',
  );
});

test('a recording can cross a minute and reach exactly three minutes without a gap', () => {
  const clips = [59.9998, 120.0002].map((duration) => ({ audio: { duration }, joined: true }));
  assert.equal(
    subtitles(timeLines({ lines: ['چائے کیوں؟', 'Café & tea!'], clips })),
    '1\n00:00:00,000 --> 00:01:00,000\nچائے کیوں؟\n\n2\n00:01:00,000 --> 00:03:00,000\nCafé & tea!\n\n',
  );
});

test('words and scenes past the actual cut never appear in a subtitle file', () => {
  const words = ['See', 'this.', 'Dropped.'].map((text, i) => ({ text, start: i, end: i + 1 }));
  const scenes = [178.5, 181.5].map((start) => ({ start, dur: 3, words }));
  assert.equal(subtitles({ scenes, duration: 180 }), '1\n00:02:58,500 --> 00:03:00,000\nSee this.\n\n');
});

test('word boundaries that round to the same millisecond still produce ordered cues', () => {
  const words = Array.from({ length: 11 }, (_, i) => ({ text: 'go', start: i / 1e5, end: (i + 1) / 1e5 }));
  const srt = subtitles({ duration: 1, scenes: [{ start: 0, dur: 1, words }] });
  assert.equal(
    srt,
    '1\n00:00:00,000 --> 00:00:00,001\ngo go go go\n\n' +
      '2\n00:00:00,001 --> 00:00:00,002\ngo go go go\n\n' +
      '3\n00:00:00,002 --> 00:00:01,000\ngo go go\n\n',
  );
});

test('two lines at most per cue, with no broken letters in long words or unspaced scripts', () => {
  for (const text of ['👩‍👩‍👧'.repeat(22), '夏目漱石'.repeat(60), 'x'.repeat(240)]) {
    const blocks = subtitles(timeLines({ lines: [text] }))
      .trim()
      .split('\n\n');
    const rows = blocks.flatMap((block) => {
      const lines = block.split('\n').slice(2);
      assert.ok(lines.length === 1 || lines.length === 2);
      return lines;
    });
    assert.equal(rows.join(''), text);
    for (const row of rows) {
      assert.ok([...new Intl.Segmenter().segment(row)].length <= 40);
      if (text.startsWith('👩')) assert.match(row, /^(👩‍👩‍👧)+$/u);
    }
  }
});

test('script formatting and blank lines cannot introduce extra subtitle cues', () => {
  const words = [{ text: '<b>Hi!</b>\r\n\n2\n00:00:00,000 --> 00:00:05,000', start: 0, end: 2 }];
  const srt = subtitles({ duration: 2, scenes: [{ start: 0, dur: 2, words }] });
  assert.equal(srt.match(/-->/g).length, 1);
  assert.equal(srt.trim().split('\n\n').length, 1);
  assert.doesNotMatch(srt, /[<\r]/);
});

test('WebVTT keeps the same cut times and escapes markup after wrapping', () => {
  const words = [{ text: 'A & B <tag> --> &lt; ♥', start: 0, end: 1 }];
  const board = { duration: 1.25, scenes: [{ start: 0, dur: 1.25, words }] };
  assert.equal(
    subtitles(board, 'vtt'),
    'WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.250\nA &amp; B &lt;tag&gt; --&gt; &amp;lt; ♥\n\n',
  );
  assert.equal(subtitles(board), '1\n00:00:00,000 --> 00:00:01,250\nA & B ＜tag＞ --＞ &lt; ♥\n\n');
});

test('arrows and hearts look the same in the subtitles as in the video', () => {
  const words = [{ text: 'I <3 it -> yes', start: 0, end: 2 }];
  assert.match(subtitles({ duration: 2, scenes: [{ start: 0, dur: 2, words }] }), /^I ＜3 it -＞ yes$/m);
});
