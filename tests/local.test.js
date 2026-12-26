import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Readable } from 'node:stream';
import { createHelper, createServer } from '../local/server.mjs';

const writer = { status: () => ({ state: 'ready', mb: 1 }) };
const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));

async function start(t, voicebox) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'arf-'));
  const folder = path.join(top, 'dist');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'index.html'), '<h1>box</h1>');
  fs.writeFileSync(path.join(top, 'secret.txt'), 'private');
  const server = createServer({ folder, voicebox, writer });
  const port = await listen(server);
  t.after(() => (server.close(), fs.rmSync(top, { recursive: true })));
  return `http://127.0.0.1:${port}`;
}

test('serves the page with the headers that allow threads', async (t) => {
  const page = await fetch(await start(t, 'http://127.0.0.1:9'));
  assert.equal(await page.text(), '<h1>box</h1>');
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin');
});

test('works without Voicebox', async (t) => {
  const url = await start(t, 'http://127.0.0.1:9');
  assert.deepEqual(await (await fetch(`${url}/local/status`)).json(), {
    app: 'animationfarm',
    voices: [],
    writer: writer.status(),
  });
  const voice = await fetch(`${url}/local/voice`, { method: 'POST', body: '{"text":"Hi","voice":"a"}' });
  assert.equal(voice.status, 502);
});

test('passes one line and one voice to Voicebox and returns the sound', async (t) => {
  let asked;
  const fake = http.createServer(async (req, res) => {
    if (req.url === '/v1/audio/voices')
      return res.end('{"data":[{"id":"kokoro:af_heart","name":"Heart","language":"en","engine":"kokoro"}]}');
    let body = '';
    for await (const chunk of req) body += chunk;
    asked = JSON.parse(body);
    res.end('RIFF');
  });
  const url = await start(t, `http://127.0.0.1:${await listen(fake)}`);
  t.after(() => fake.close());
  const { voices } = await (await fetch(`${url}/local/status`)).json();
  assert.deepEqual(voices, [{ id: 'kokoro:af_heart', name: 'Heart', language: 'en' }]);
  const sound = await fetch(`${url}/local/voice`, { method: 'POST', body: '{"text":"Hi","voice":"kokoro:af_heart"}' });
  assert.equal(await sound.text(), 'RIFF');
  assert.deepEqual(asked, { model: 'tts-1', voice: 'kokoro:af_heart', input: 'Hi', response_format: 'wav' });
});

// Answers like the real app: backend/routes/openai_compat.py in github.com/jamiepine/voicebox.
async function openVoicebox(t, { voices = [], speech }) {
  const fake = http.createServer((req, res) => {
    if (req.url === '/v1/audio/voices') return res.end(JSON.stringify({ object: 'list', data: voices }));
    res.writeHead(speech.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(speech.body));
  });
  t.after(() => fake.close());
  return start(t, `http://127.0.0.1:${await listen(fake)}`);
}

test('puts the English voices first and keeps the order of Voicebox otherwise', async (t) => {
  const voices = [
    ['a', 'ur'],
    ['b', 'en'],
    ['c', null],
    ['d', 'en-GB'],
  ].map(([id, language]) => ({ id, name: id, language }));
  const url = await openVoicebox(t, { voices });
  const status = await (await fetch(`${url}/local/status`)).json();
  assert.deepEqual(
    status.voices.map((v) => v.id),
    ['b', 'd', 'a', 'c'],
  );
});

test('when Voicebox says no, the answer is its own reason and not that it is closed', async (t) => {
  const body = { error: { message: 'The model is not downloaded yet.', code: 'model_not_downloaded' } };
  const url = await openVoicebox(t, { speech: { status: 400, body } });
  const answer = await fetch(`${url}/local/voice`, { method: 'POST', body: '{"text":"Hi","voice":"a"}' });
  assert.equal(answer.status, 400);
  assert.deepEqual(await answer.json(), { error: 'The model is not downloaded yet.' });
});

test('an odd address never stops the helper', async (t) => {
  const url = await start(t, 'http://127.0.0.1:9');
  for (const address of ['//', '/%00', '/..%5C..%5Csecret.txt']) {
    const answer = await fetch(url + address, { signal: AbortSignal.timeout(3000) });
    assert.notEqual(await answer.text(), 'private', address);
  }
  assert.equal((await fetch(url)).status, 200);
});

test('refuses other websites, bad input and files outside the page folder', async (t) => {
  const url = await start(t, 'http://127.0.0.1:9');
  const other = await fetch(`${url}/local/status`, { headers: { Origin: 'https://example.com' } });
  assert.equal(other.status, 403);
  assert.equal((await fetch(`${url}/local/voice`, { method: 'POST', body: 'nonsense' })).status, 400);
  for (const body of ['null', '5', '[]', '{}']) {
    const answer = await fetch(`${url}/local/voice`, { method: 'POST', body });
    assert.equal(answer.status, 400, body);
    assert.deepEqual(await answer.json(), { error: 'bad request' }, body);
  }
  assert.equal((await fetch(`${url}/..%2Fsecret.txt`)).status, 404);
  assert.equal((await fetch(`${url}/%E0%A4%A`)).status, 400);
});

test('answers a request for part of a sound, as Safari asks for it', async (t) => {
  const url = await start(t, 'http://127.0.0.1:9');
  const part = async (range) => {
    const answer = await fetch(url, { headers: { range } });
    return [answer.status, answer.headers.get('content-range'), await answer.text()];
  };
  assert.deepEqual(await part('bytes=0-1'), [206, 'bytes 0-1/12', '<h']);
  assert.deepEqual(await part('bytes=7-'), [206, 'bytes 7-11/12', '</h1>']);
  assert.deepEqual(await part('bytes=4-999'), [206, 'bytes 4-11/12', 'box</h1>']);
  assert.deepEqual(
    await part('bytes=99-'),
    [200, null, '<h1>box</h1>'],
    'a part that is not there gives the whole file',
  );
});

test('the helper keeps multibyte characters split between request chunks', async () => {
  const text = 'हेलो 🌍';
  const bytes = Buffer.from(JSON.stringify({ text }));
  const chunks = Array.from(bytes, (byte) => Buffer.of(byte));
  const req = Object.assign(Readable.from(chunks), {
    method: 'POST',
    url: '/local/write',
    headers: { host: 'localhost' },
  });
  const helper = createHelper({ writer: { get() {}, ask: ({ text }) => text } });
  const res = new http.ServerResponse(req);
  let result;
  res.write = (line) => {
    result = JSON.parse(line);
  };
  await helper(req, res);
  assert.deepEqual(result, { text });
});
