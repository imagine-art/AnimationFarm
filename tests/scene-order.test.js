import assert from 'node:assert/strict';
import test from 'node:test';
import { editScene } from '../src/ui/scene-order.js';
import { carryPictures, planScenes } from '../src/modules/plan/index.js';

test('a moved picture follows its words and duplicates are independent', async () => {
  const script = 'A dog runs. A cat sleeps.';
  const board = planScenes({ script, vocabulary: {} });
  board.scenes[1].props = [{ icon: 'own-1' }];
  const box = {
    script,
    setScript(text) {
      this.script = text;
    },
  };
  const makeBoard = (script, before) => {
    const next = planScenes({ script, vocabulary: {} });
    next.scenes = carryPictures({ oldScenes: before.scenes, newScenes: next.scenes });
    return { board: next };
  };
  const options = { box, board, makeBoard, voice: {}, say: assert.fail, make() {}, focus() {} };
  await editScene({ ...options, index: 1, action: 'Move up' });
  assert.equal(box.script, 'A cat sleeps.\nA dog runs.');
  assert.equal(box.board.scenes[0].props[0].icon, 'own-1');
  await editScene({ ...options, board: box.board, index: 0, action: 'Duplicate' });
  box.board.scenes[0].props[0].icon = 'own-2';
  assert.equal(box.board.scenes[1].props[0].icon, 'own-1');
});
