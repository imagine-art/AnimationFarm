// A file past the 2 GiB a single buffer can hold must still be served, in pieces.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../local/server.mjs';

const SIZE = 2.5 * 1024 ** 3; // above the buffer ceiling that used to end the helper
const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));

test('a reel larger than 2 GiB is served in pieces, and HEAD answers first', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'farm-big-'));
  const reel = path.join(folder, 'reel.mp4');
  fs.writeFileSync(reel, '');
  fs.truncateSync(reel, SIZE); // sparse: no space used, the size is real
  fs.writeFileSync(path.join(folder, 'index.html'), '<p>ok</p>');
  const server = createServer({ folder });
  const port = await listen(server);
  t.after(() => {
    server.close();
    fs.rmSync(folder, { recursive: true, force: true });
  });

  // Safari plays a sound only when it can ask for part of the file.
  const part = await fetch(`http://127.0.0.1:${port}/reel.mp4`, { headers: { Range: 'bytes=100-199' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 100-199/${SIZE}`);
  assert.equal((await part.arrayBuffer()).byteLength, 100);

  // Browsers and CDNs ask with HEAD before they stream.
  const head = await fetch(`http://127.0.0.1:${port}/reel.mp4`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), String(SIZE));
  assert.equal(head.headers.get('accept-ranges'), 'bytes');

  // A range past the end still gives the whole file, as it always has (tests/local.test.js).
  const past = await fetch(`http://127.0.0.1:${port}/index.html`, { headers: { Range: 'bytes=99-' } });
  assert.equal(past.status, 200);
  assert.equal(await past.text(), '<p>ok</p>');

  const plain = await fetch(`http://127.0.0.1:${port}/index.html`);
  assert.equal(plain.status, 200);
  assert.equal(await plain.text(), '<p>ok</p>');
});
