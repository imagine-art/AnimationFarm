import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

// Windows PowerShell may load an Expand-Archive module that requires a newer .NET.
// The destination is new, so the two-argument .NET extractor is enough.
function extractZip(file, destination) {
  if (process.platform === 'win32') {
    execFileSync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      [
        "$ErrorActionPreference = 'Stop'",
        'Add-Type -AssemblyName System.IO.Compression.FileSystem',
        '[System.IO.Compression.ZipFile]::ExtractToDirectory($env:AF_ZIP, $env:AF_DEST)',
      ].join('; '),
    ], {
      env: {
        ...process.env,
        AF_ZIP: file,
        AF_DEST: destination,
      },
    });
  } else {
    execFileSync('unzip', ['-q', file, '-d', destination]);
  }
}

function tarExecutable() {
  if (process.platform === 'win32') {
    return path.join(
      process.env.SystemRoot ?? process.env.WINDIR ?? 'C:\\Windows',
      'System32',
      'tar.exe'
    );
  }

  return 'tar';
}

function listTar(file) {
  return execFileSync(
    tarExecutable(),
    ['-tzf', file],
    { encoding: 'utf8' }
  );
}

test(
  'the Pages download runs from a folder with spaces and includes editable source without private files',
  async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'local edition '));
    t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
    for (const dir of ['dist/assets', 'pages', 'local']) fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.cpSync('local', path.join(root, 'local'), { recursive: true });
    fs.writeFileSync(path.join(root, 'dist/index.html'), 'local app');
    fs.writeFileSync(path.join(root, 'dist/assets/test.js'), 'local asset');
    fs.writeFileSync(path.join(root, 'pages/index.html'), 'online only');
    fs.writeFileSync(path.join(root, 'LICENSE'), 'license');
    fs.writeFileSync(path.join(root, 'local/private.key'), 'excluded');
    fs.writeFileSync(path.join(root, '.env'), 'excluded');
    for (const dir of ['factory', 'schemas', 'scripts', 'src', 'public', 'tests', 'vendor', 'build-pack']) {
      fs.mkdirSync(path.join(root, dir));
      fs.writeFileSync(path.join(root, dir, 'file.js'), 'source');
    }
    for (const file of [
      'package.json',
      'package-lock.json',
      'index.html',
      'browse.html',
      'category.html',
      'creator.html',
      'editor.html',
      'looks-sheet.html',
      'vite.config.js',
      'vite.demo.config.js',
      'playwright.config.js',
    ])
      fs.writeFileSync(path.join(root, file), file);
    fs.writeFileSync(path.join(root, 'src/.env.local'), 'excluded');
    fs.writeFileSync(path.join(root, 'src/private.key'), 'excluded');
    try {
      fs.symlinkSync(
        path.join(root, '.env'),
        path.join(root, 'src/pointer.js')
      );
    } catch (error) {
      // Windows symlink creation may require Developer Mode or elevation.
      if (
        process.platform !== 'win32' ||
        !['EPERM', 'EACCES'].includes(error.code)
      ) {
        throw error;
      }
    }

    execFileSync(process.execPath, [path.resolve('scripts/package-local.mjs')], { cwd: root });
    assert.equal(fs.readFileSync(path.join(root, 'pages/index.html'), 'utf8'), 'online only');
    const zip = path.join(root, 'pages/AnimationFarm-local.zip');
    const extracted = path.join(root, 'test download');
    extractZip(zip, extracted);
    assert.deepEqual(fs.readdirSync(extracted), ['AnimationFarm']);
    const app = path.join(extracted, 'AnimationFarm');
    assert.deepEqual(fs.readdirSync(app).sort(), [
      'LICENSE',
      'README.txt',
      'Start Linux.sh',
      'Start Mac.command',
      'Start Windows.cmd',
      'dist',
      'local',
      'source',
    ]);
    const source = path.join(app, 'source');
    assert.deepEqual(fs.readdirSync(path.join(source, 'src')), ['file.js']);
    for (const file of [
      'scripts/file.js',
      'tests/file.js',
      'vendor/file.js',
      'public/file.js',
      'factory/file.js',
      'schemas/file.js',
      'index.html',
      'browse.html',
      'category.html',
      'creator.html',
      'editor.html',
      'package.json',
      'package-lock.json',
      'vite.config.js',
      'vite.demo.config.js',
      'playwright.config.js',
      'looks-sheet.html',
      'local/server.mjs',
      'LICENSE',
    ]) {
      assert.deepEqual(fs.readFileSync(path.join(source, file)), fs.readFileSync(path.join(root, file)));
    }
    for (const file of ['build-pack', 'local/private.key', '.env', 'pages', 'dist'])
      assert.equal(fs.existsSync(path.join(source, file)), false);
    assert.deepEqual(
      fs.readdirSync(path.join(app, 'local')),
      fs.readdirSync('local').filter((name) => !name.startsWith('.')),
    );
    const packed = listTar(
      path.join(root, 'pages/AnimationFarm-local.tar.gz')
    ).replaceAll('\\', '/');

    assert.match(packed, /^AnimationFarm\/local\/setup\.mjs$/m);
    assert.match(fs.readFileSync(path.join(app, 'README.txt'), 'utf8'), /Node.js 22\.12/);
    assert.match(fs.readFileSync(path.join(app, 'README.txt'), 'utf8'), /Windows, use npm ci --ignore-scripts/);
    // Verify that both Unix launchers retain their shell scripts.
    for (const name of ['Start Mac.command', 'Start Linux.sh']) {
      assert.ok(
        fs.readFileSync(path.join(app, name), 'utf8')
          .startsWith('#!/bin/sh')
      );

      if (process.platform !== 'win32') {
        fs.accessSync(
          path.join(app, name),
          fs.constants.X_OK
        );
      }
    }

    // Check the Windows launcher too.
    assert.match(
      fs.readFileSync(path.join(app, 'Start Windows.cmd'), 'utf8'),
      /node local/
    );

    // Run the local server directly with Node on Windows.
    const command = process.platform === 'win32'
      ? process.execPath
      : path.join(app, 'Start Linux.sh');

    const args = process.platform === 'win32'
      ? ['local/server.mjs']
      : [];

    const server = spawn(command, args, {
      cwd: app,
      env: { ...process.env, NO_OPEN: '1', PORT: '0' },
    });
    const closed = once(server, 'close');
    try {
      const [first] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
      const url = String(first).match(/http:\/\/localhost:\d+\//)[0];
      assert.equal(await (await fetch(url)).text(), 'local app');
      assert.equal(await (await fetch(url + 'assets/test.js')).text(), 'local asset');
    } finally {
      // Windows holds the app directory until the server has actually exited.
      server.kill();
      await closed;
    }
  },
);
