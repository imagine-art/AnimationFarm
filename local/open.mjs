#!/usr/bin/env node
// Opens the app in the browser. What the shortcut on the desktop starts: the app runs in the background, without a
// window of its own, and a second click only opens the page again.
//   node local/open.mjs          start it if it is not running, and open the page
//   node local/open.mjs --stop   end it
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openBrowser, running } from './server.mjs';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Out: the address of the app
export async function startApp({ env = {} } = {}) {
  const there = await running();
  if (there) return there;
  spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))], {
    // The shortcut must use one of the ports that running() checks.
    env: { ...process.env, ...env, PORT: undefined, NO_OPEN: '1', IN_BACKGROUND: '1' },
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  }).unref();
  for (let tries = 0; tries < 100; tries++) {
    await wait(100);
    const url = await running();
    if (url) return url;
  }
  throw new Error('The app did not start.');
}

export async function stopApp() {
  const url = await running();
  if (!url) return;
  await fetch(`${url}local/stop`, { method: 'POST' }).catch(() => {});
  for (let tries = 0; tries < 50 && (await running()); tries++) await wait(100);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  if (process.argv.includes('--stop')) await stopApp();
  else openBrowser(await startApp());
}
