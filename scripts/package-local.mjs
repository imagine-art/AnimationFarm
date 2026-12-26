// The Pages build offers the full local app, ready to run without npm: as a ZIP for people, and as a .tar.gz for the one
// command in public/install.sh and public/install.ps1, because every system can open that without another program.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zip } from '../factory/publish/zip.js';

const readme = `AnimationFarm

You need Node.js 22.12 or newer. You can get it at https://nodejs.org/.

Extract the whole ZIP. Open the AnimationFarm folder and start the app.

  Windows    Double-click Start Windows.cmd
  Mac        Double-click Start Mac.command
  Linux      Open a terminal here and run sh "Start Linux.sh"

You can also run node local/server.mjs from this folder on any of these systems.
If the browser stays closed, open the address in the terminal in Chrome.
Keep the terminal open while you make your reel. Press Ctrl+C there to stop.

Choose Only this computer and everything is made here: a free AI writes the script and a free
voice reads it. The first time, the app downloads the writer (3.4 GB) and the voice. If you have
Voicebox, start it before opening the page to see its voices in the menu.

For a shortcut on your desktop, run node local/setup.mjs from this folder. It also pins the app
to the bar at the bottom on Mac and Ubuntu. node local/setup.mjs --remove takes it all away again.

The app opens on the homepage of AnimationFarm. Press a creator's card, then Create a
video like this, or press New video and choose a creator or category there. Say what your
video is about and press Create video.

In Export, drag the slider to pick a cover. You can save that frame as a PNG,
timed captions as an SRT file, and any narration as a separate WAV file.

The source folder contains the complete editor, assets, tests and build scripts.
To change the app, open a terminal in source, run npm ci and then npm run dev.
On Windows, use npm ci --ignore-scripts instead of npm ci.
Run npm run local there to build and start your own version with Voicebox.
The Start files above always open the original prebuilt version.

See LICENSE and dist/THIRD-PARTY-NOTICES.txt for credits and licenses.
`;

const checkNode = `node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>22 || a===22 && b>=12 ? 0 : 1)"`;
const needNode = 'Please install Node.js 22.12 or newer from https://nodejs.org/ and try again.';
const windows = `@echo off
cd /d "%~dp0" || exit /b 1
${checkNode}
if errorlevel 1 (
  echo ${needNode}
  pause
  exit /b 1
)
node local\\server.mjs
if errorlevel 1 pause
`;
const unix = `#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! ${checkNode}; then
  echo "${needNode}"
  echo "Press Enter to close."
  read -r reply
  exit 1
fi
exec node local/server.mjs
`;

// Keep the project separate from the app's web root. Never copy the checkout or its history wholesale.
function copySource(app) {
  const source = path.join(app, 'source');
  const inputs = [
    'LICENSE',
    'index.html',
    'browse.html',
    'category.html',
    'creator.html',
    'editor.html',
    'looks-sheet.html',
    'package.json',
    'package-lock.json',
    'vite.config.js',
    'vite.demo.config.js',
    'playwright.config.js',
    'local',
    'factory',
    'public',
    'schemas',
    'scripts',
    'src',
    'tests',
    'vendor',
  ];
  const tracked = fs.existsSync('.git')
    ? new Set(execFileSync('git', ['ls-files', '-z', '--', ...inputs], { encoding: 'utf8' }).split('\0'))
    : null;
  function filter(file) {
    const name = path.basename(file);
    if (
      name.startsWith('.') ||
      name === 'headtts' ||
      name === 'node_modules' ||
      file === path.join('public', 'catalog')
    )
      return false;
    const entry = fs.lstatSync(file);
    if (entry.isDirectory()) return true;
    if (!entry.isFile() || /\.(key|pem|p12|pfx)$|^(credentials|secrets)/i.test(name)) return false;
    return !tracked || tracked.has(path.relative('.', file).split(path.sep).join('/'));
  }
  for (const input of inputs) fs.cpSync(input, path.join(source, input), { recursive: true, filter });
}

// Walk the staged app in a stable order.
// ZIP paths always use forward slashes, on every operating system.
function archiveFiles(directory, root = directory) {
  return fs.readdirSync(directory, { withFileTypes: true })
    .sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    )
    .flatMap((entry) => {
      const file = path.join(directory, entry.name);

      if (entry.isSymbolicLink()) {
        throw new Error('Cannot package a symbolic link: ' + file);
      }

      if (entry.isDirectory()) {
        return archiveFiles(file, root);
      }

      if (!entry.isFile()) {
        throw new Error('Cannot package a non-file entry: ' + file);
      }

      const relative = path.relative(root, file)
        .split(path.sep)
        .join('/');

      const executable =
        relative === 'AnimationFarm/Start Mac.command' ||
        relative === 'AnimationFarm/Start Linux.sh';

      const permissions = executable
        ? 0o755
        : fs.statSync(file).mode & 0o777;

      return [{
        path: relative,
        data: fs.readFileSync(file),
        mode: 0o100000 | permissions,
      }];
    });
}

// Stage only files meant for distribution. A fresh archive drops stale assets after a rebuild.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arf-'));
try {
  const app = path.join(tmp, 'AnimationFarm');
  copySource(app);
  fs.cpSync(path.join(app, 'source/local'), path.join(app, 'local'), { recursive: true });
  fs.copyFileSync('LICENSE', path.join(app, 'LICENSE'));
  fs.cpSync('dist', path.join(app, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(app, 'README.txt'), readme);
  fs.writeFileSync(path.join(app, 'Start Windows.cmd'), windows.replaceAll('\n', '\r\n'));
  for (const name of ['Start Mac.command', 'Start Linux.sh']) {
    fs.writeFileSync(path.join(app, name), unix, { mode: 0o755 });
  }
  const file = 'AnimationFarm-local.zip';
  // Generate the desktop ZIP with Node.js. No system zip executable required.
  fs.writeFileSync(
    path.join(tmp, file),
    zip(archiveFiles(app, tmp))
  );

  fs.copyFileSync(path.join(tmp, file), path.join('pages', file));

  // Windows includes tar.exe. Use its absolute path instead of Git Bash's
  // tar, which can mishandle Windows drive-letter paths.
  const tar = process.platform === 'win32'
    ? path.join(
        process.env.SystemRoot ?? process.env.WINDIR ?? 'C:\\Windows',
        'System32',
        'tar.exe'
      )
    : 'tar';

  execFileSync(tar, [
    '-czf',
    path.resolve('pages/AnimationFarm-local.tar.gz'),
    '-C',
    tmp,
    'AnimationFarm',
  ]);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
