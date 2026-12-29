// The renderer serves the engine at / and a project outside it at /external/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { resolveTargetUrl } from '../factory/shared/explainer-engine/core/render/browser.mjs';
import { startStaticServer } from '../factory/shared/explainer-engine/core/render/server.mjs';

function folders(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folders-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (name) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, name);
    return file;
  };
  return { root, put };
}

test('a film in a folder whose name starts like the engine folder is outside the engine', (t) => {
  const { root, put } = folders(t);
  const engine = path.join(root, 'engine');
  const beside = resolveTargetUrl(put('engine-films/film/index.html'), '', engine);
  assert.equal(beside.urlPath, '/external/index.html');
  assert.equal(beside.extraMount, path.join(root, 'engine-films/film'));
  const inside = resolveTargetUrl(put('engine/films/index.html'), '', engine);
  assert.equal(inside.urlPath, '/films/index.html');
  assert.equal(inside.extraMount, null);
});

test('the server hands out files of its two folders and not of the folders beside them', async (t) => {
  const { root, put } = folders(t);
  for (const name of ['engine/a.txt', 'engine/..b.txt', 'engine-films/c.txt', 'film/d.txt', 'film-private/e.txt'])
    put(name);
  const server = await startStaticServer({ rootDir: path.join(root, 'engine'), extraMount: path.join(root, 'film') });
  t.after(() => server.close());
  const get = async (url) => {
    const answer = await fetch(server.baseUrl + url);
    return answer.ok ? answer.text() : answer.status;
  };
  assert.equal(await get('/a.txt'), 'engine/a.txt');
  assert.equal(await get('/..b.txt'), 'engine/..b.txt');
  assert.equal(await get('/external/d.txt'), 'film/d.txt');
  assert.equal(await get('/..%2Fengine-films%2Fc.txt'), 403);
  assert.equal(await get('/external/..%2Ffilm-private%2Fe.txt'), 403);
});
