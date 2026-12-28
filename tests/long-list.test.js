// A long list of short lines, from the script to the storyboard. Vite opens the conductor, as it does for the page.
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createServer } from 'vite';

const list = (count) => Array.from({ length: count }, (_, i) => `Fact ${i + 1} is true.`);

test('a list of short lines keeps its end when all of it fits in 3 minutes', async (t) => {
  const server = await createServer({
    root: path.resolve(import.meta.dirname, '..'),
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    logLevel: 'error',
  });
  t.after(() => server.close());
  const { makeBoard } = await server.ssrLoadModule('/src/conductor.js');
  const spoken = (board) => board.scenes.map((scene) => scene.line).join(' ');

  for (const count of [30, 60, 76, 100]) {
    const script = list(count).join(' ');
    const { board, seconds } = makeBoard(script);
    assert.equal(spoken(board), script, `${count} lines`);
    assert.ok(board.scenes.length <= 40 && board.duration <= 180);
    assert.ok(Math.abs(seconds - board.duration) < 0.01, 'the length that people read is that of the reel');
  }

  // Too long in any case: the reel is full, and people are told how long the whole script is.
  const long = makeBoard(list(400).join(' '));
  assert.ok(long.seconds > 900);
  assert.ok(long.board.duration > 165 && long.board.duration <= 180);

  // A reel from before keeps its old cut, so that its numbered picture changes still fit.
  const script = list(100).join(' ');
  const old = makeBoard(script, { legacyScript: script });
  assert.match(old.board.scenes.at(-1).line, /Fact 75 is true\.$/);
});
