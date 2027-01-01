#!/usr/bin/env node
// Serves the local edition on this computer. Its headers let the voice use several processor threads.
// If the free Voicebox app is open, its voices appear in the voice menu. writer.mjs turns ideas into scripts.
//
//   GET  /local/status  => { app, voices: [{ id, name, language }], writer: { state, mb } }
//   POST /local/write   { text } => one JSON object in every line: { progress } while the writer is downloaded, which
//                       happens once, then { text } or { error }. An error is a code from writer.mjs or fetch.mjs
//   POST /local/writer  downloads the writer now, with the same lines and { ready } at the end
//   POST /local/stop    ends the app that runs in the background
//   POST /local/voice   { text, voice } => WAV audio. 502 when Voicebox is closed, else Voicebox's own number and reason
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { pipeline } from 'node:stream';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createWriter } from './writer.mjs';

const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.md': 'text/plain; charset=utf-8',
  '.mjs': 'text/javascript',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.zip': 'application/zip',
};
const HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'X-Content-Type-Options': 'nosniff',
};
const HOME = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
const MAX_BODY = 20_000;
const APP = 'animationfarm';
const PORTS = [4321, 4330]; // the first one that is free
const LONG = 12 * 60; // minutes in the background without a visit, until it ends by itself

async function voices(voicebox) {
  try {
    const answer = await fetch(`${voicebox}/v1/audio/voices`, { signal: AbortSignal.timeout(1500) });
    if (!answer.ok) return [];
    const all = (await answer.json()).data.map(({ id, name, language }) => ({ id, name, language }));
    const english = (voice) => /^en\b/i.test(voice.language);
    return [...all.filter(english), ...all.filter((voice) => !english(voice))];
  } catch {
    return []; // Voicebox is not open. The page simply shows its own voices.
  }
}

async function readJson(req) {
  req.setEncoding('utf8'); // a character can span two network chunks
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error('too long');
  }
  return JSON.parse(body);
}

const send = (res, status, type, body, more) => {
  res.writeHead(status, { ...HEADERS, 'Content-Type': type, ...more });
  res.end(body);
};
const json = (res, status, value) => send(res, status, TYPES['.json'], JSON.stringify(value));

// text: what to write, or nothing to only download the writer
async function write({ res, writer, text }) {
  const gone = new AbortController(); // the person pressed Stop, or closed the page
  res.on('close', () => gone.abort());
  res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/x-ndjson' });
  const line = (value) => gone.signal.aborted || res.write(`${JSON.stringify(value)}\n`);
  let last = -1;
  const onProgress = (k) => {
    if (k - last < 0.002 && k < 1) return;
    line({ progress: (last = k) });
  };
  try {
    await writer.get({ onProgress }); // goes on when somebody closes the page, so that it is there the next time
    if (!text) line({ ready: true });
    else if (!gone.signal.aborted) line({ text: await writer.ask({ text, signal: gone.signal }) });
  } catch (error) {
    if (!gone.signal.aborted) console.error(error.message);
    line({ error: error.code && /^[A-Z_]+$/.test(error.code) ? error.code : 'WRITER_FAILED' });
  }
  res.end();
}

// Answers everything under /local/, and false for the rest. The dev server uses it too.
export function createHelper({ voicebox = 'http://127.0.0.1:17493', writer = createWriter(), onStop } = {}) {
  return async function help(req, res) {
    // Only pages from this computer may use it. Other websites are refused.
    const { host = '', origin } = req.headers;
    if (!HOME.test(host) || (origin && origin !== `http://${host}`)) return json(res, 403, { error: 'not allowed' });

    const [pathname] = req.url.split('?');
    if (req.method === 'GET' && pathname === '/local/status')
      return json(res, 200, { app: APP, voices: await voices(voicebox), writer: writer.status() });
    if (req.method === 'POST' && pathname === '/local/writer') return write({ res, writer });
    if (req.method === 'POST' && pathname === '/local/write') {
      const { text } = (await readJson(req).catch(() => null)) ?? {}; // null is JSON too
      if (typeof text !== 'string' || !text.trim()) return json(res, 400, { error: 'bad request' });
      return write({ res, writer, text });
    }
    if (req.method === 'POST' && pathname === '/local/stop' && onStop) {
      json(res, 200, {});
      return onStop();
    }

    if (req.method === 'POST' && pathname === '/local/voice') {
      try {
        const { text, voice } = (await readJson(req)) ?? {}; // null is JSON too
        if (typeof text !== 'string' || !text.trim() || typeof voice !== 'string') throw new Error('bad request');
        const answer = await fetch(`${voicebox}/v1/audio/speech`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'tts-1', voice, input: text, response_format: 'wav' }),
        });
        if (!answer.ok) {
          const reason = (await answer.json().catch(() => null))?.error?.message; // such as a voice that is not downloaded
          return json(res, answer.status, { error: reason ?? 'Voicebox could not make this voice' });
        }
        return send(res, 200, 'audio/wav', Buffer.from(await answer.arrayBuffer()));
      } catch (error) {
        const offline = error instanceof TypeError;
        return json(res, offline ? 502 : 400, { error: offline ? 'Voicebox is not open' : 'bad request' });
      }
    }
    return false;
  };
}

export function createServer({ folder, ...tools }) {
  const help = createHelper(tools);
  return http.createServer(async (req, res) => {
    if ((await help(req, res)) !== false) return;
    const [pathname] = req.url.split('?');
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'not allowed' });
    let file, size;
    try {
      file = path.join(folder, decodeURIComponent(pathname), pathname.endsWith('/') ? 'index.html' : '');
      const stat = fs.statSync(file);
      if (!file.startsWith(folder + path.sep) || !stat.isFile()) throw new Error('not found');
      size = stat.size;
    } catch (error) {
      const bad = error instanceof URIError;
      return json(res, bad ? 400 : 404, { error: bad ? 'bad address' : 'not found' });
    }
    const type = TYPES[path.extname(file)] || 'application/octet-stream';
    // The file is streamed, never read whole: a reel can be past the 2 GiB one buffer holds.
    const stream = (start, end, headers) => {
      res.writeHead(headers['Content-Range'] ? 206 : 200, {
        ...HEADERS,
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        ...headers,
      });
      if (req.method === 'HEAD') return res.end();
      pipeline(fs.createReadStream(file, { start, end }), res, (error) => {
        if (error && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(error.message);
      });
    };
    // Safari plays a sound only when it can ask for a part of the file.
    const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range) ?? [];
    const start = from === undefined ? 0 : Number(from);
    const end = Math.min(Number(to || Infinity), size - 1);
    // A part that is not there still gives the whole file, as it always has (tests/local.test.js).
    if (from === undefined || start >= size || start > end) {
      if (size === 0) {
        res.writeHead(200, { ...HEADERS, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': 0 });
        return res.end();
      }
      return stream(0, size - 1, { 'Content-Length': size });
    }
    stream(start, end, { 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
  });
}

// Out: the address of the app that runs on this computer already, or undefined
export async function running() {
  const [first, last] = PORTS;
  const ports = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const found = await Promise.all(
    ports.map(async (port) => {
      const url = `http://localhost:${port}/`;
      try {
        const answer = await fetch(`${url}local/status`, { signal: AbortSignal.timeout(2500) });
        return (await answer.json()).app === APP ? url : undefined;
      } catch {
        return undefined; // nobody is there, or another program
      }
    }),
  );
  return found.find(Boolean);
}

export function openBrowser(url) {
  const windows = process.platform === 'win32';
  const [command, args] = windows
    ? ['cmd', ['/c', 'start', '', url]]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  // Detached, so that a browser started here stays open when this helper stops. On Windows that is already so, and
  // detached would only flash a second black window.
  spawn(command, args, { stdio: 'ignore', detached: !windows })
    .on('error', () => {})
    .unref();
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const folder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
  if (!fs.existsSync(path.join(folder, 'index.html'))) {
    console.error('The page is not built yet. Run: npm run build');
    process.exit(1);
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit()); // the writer stops too
  const fixed = process.env.PORT; // for tests. 0 is any port that is free
  const there = !fixed && (await running());
  if (there) {
    console.log(`AnimationFarm is already open at ${there}`);
    if (!process.env.NO_OPEN) openBrowser(there);
    process.exit();
  }
  const server = createServer({ folder, onStop: () => setTimeout(() => process.exit(), 100) });
  if (process.env.IN_BACKGROUND) {
    let minutes = 0;
    server.on('request', () => (minutes = 0));
    setInterval(() => ++minutes >= LONG && process.exit(), 60_000).unref();
  }
  let port = Number(fixed ?? PORTS[0]);
  server.on('error', (error) => {
    // Windows answers EACCES for the addresses that it keeps for itself.
    if (['EADDRINUSE', 'EACCES'].includes(error.code) && !fixed && port < PORTS[1]) server.listen(++port, '127.0.0.1');
    else throw error;
  });
  server.on('listening', () => {
    const url = `http://localhost:${server.address().port}/`;
    console.log(`AnimationFarm is open at ${url}\nClose this window to stop it.`);
    if (!process.env.NO_OPEN) openBrowser(url);
  });
  server.listen(port, '127.0.0.1');
}
