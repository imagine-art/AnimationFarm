// The renderer of the shared engine must not say that a film is ready when its sound was not there
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { renderExplainer } from '../factory/shared/explainer-engine/core/render/render-video.mjs';

test('a sound file that is not there stops the render before the first frame', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'render-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const page = path.join(folder, 'index.html');
  fs.writeFileSync(page, '<!doctype html>');
  let opened = 0;
  const browserInstance = {
    newContext() {
      opened++;
      throw new Error('the browser was opened');
    },
  };
  const render = (options) => renderExplainer({ target: page, browserInstance, ...options });
  const outMp4 = path.join(folder, 'film.mp4');
  const missing = path.join(folder, 'mix.wav');

  await assert.rejects(render({ outMp4, audioPath: missing }), /Audio file not found: .*mix\.wav/);
  assert.equal(opened, 0);
  assert.deepEqual(fs.readdirSync(folder), ['index.html']);

  fs.writeFileSync(missing, 'sound');
  await assert.rejects(render({ outMp4, audioPath: missing }), /the browser was opened/);
  await assert.rejects(render({ outMp4 }), /the browser was opened/, 'a film without sound is fine');
});
