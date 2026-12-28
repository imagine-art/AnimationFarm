// The person's own clip: what the modules keep, carry and leave out, without a browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { addOwnClip, isClipName } from '../src/modules/clips/index.js';
import { isDraft } from '../src/modules/drafts/index.js';
import { carryPictures, checkBoard, planScenes, putPicture } from '../src/modules/plan/index.js';
import { timeLines } from '../src/modules/timing/index.js';

const pictures = JSON.parse(fs.readFileSync(new URL('../src/modules/pictures/pictures.json', import.meta.url)));
const vocabulary = Object.fromEntries(Object.entries(pictures).map(([name, p]) => [name, p.tags]));
const plan = (script) => planScenes({ script, vocabulary });

test('a file over 200 MB is refused before it is read', async () => {
  await assert.rejects(addOwnClip({ size: 200 * 1024 * 1024 + 1, name: 'long.mp4' }), { code: 'CLIP_TOO_BIG' });
  assert.ok(isClipName('clip-3'));
  assert.ok(!isClipName('own-3') && !isClipName(undefined));
});

test('a clip takes the place of the drawing, and taking it away draws the scene again', () => {
  const [before] = plan('The dog ran home.').scenes;
  const playing = putPicture({ scene: before, index: 0, slot: 0, clip: 'clip-1' });
  assert.equal(playing.clip, 'clip-1');
  assert.deepEqual(playing.props, before.props, 'the pictures come back when the clip goes');
  assert.deepEqual(putPicture({ scene: playing, index: 0, slot: 0, clip: null }), before);
});

test('a clip stays with its line when other words change', () => {
  const oldScenes = plan('Coffee has a fake key. The dog ran home.').scenes;
  oldScenes[1].clip = 'clip-1';
  const newScenes = plan('Tea has a real key. A new line. The dog ran home.').scenes;
  assert.deepEqual(
    carryPictures({ oldScenes, newScenes }).map((s) => s.clip),
    [undefined, undefined, 'clip-1'],
  );
});

test('a draft or a link never holds a clip, and a draft only says that there was one', () => {
  const { scenes, ...rest } = plan('The dog ran home. The cat slept.');
  const timing = timeLines({ lines: scenes.map((s) => s.line) });
  const board = { ...rest, duration: timing.duration, scenes: scenes.map((s, i) => ({ ...s, ...timing.scenes[i] })) };
  board.scenes[0].clip = 'clip-1';
  const read = checkBoard(JSON.parse(JSON.stringify(board)));
  assert.ok(read.ok);
  assert.ok(read.board.scenes.every((s) => !('clip' in s)));
  const draft = {
    version: 1,
    script: 'The dog ran home.',
    look: null,
    mood: 'auto',
    from: null,
    swaps: [],
    endLine: true,
  };
  assert.ok(isDraft({ ...draft, videos: true }));
  assert.ok(!isDraft({ ...draft, videos: 'clip-1' }));
});
