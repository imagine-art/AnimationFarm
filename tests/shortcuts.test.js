// The shortcut and the pin that the one command makes, in folders of their own, so that nobody's desktop changes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { addShortcuts, removeShortcuts } from '../local/shortcuts.mjs';

test('one shortcut, one pin, and both go away again', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "it's a home "));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const places = { desktop: path.join(home, 'Desktop'), apps: path.join(home, 'Apps') };
  for (const folder of Object.values(places)) fs.mkdirSync(folder);
  const mac = process.platform === 'darwin';
  if (mac) {
    places.dock = path.join(home, 'bar.plist');
    fs.writeFileSync(
      places.dock,
      '<plist version="1.0"><dict><key>persistent-apps</key><array><string>Mail</string></array></dict></plist>',
    );
  }
  const mine = path.join(places.desktop, 'My notes.txt');
  fs.writeFileSync(mine, 'mine');
  const app = path.resolve('.');
  for (let twice = 0; twice < 2; twice++) await addShortcuts({ places, home, node: process.execPath, app });
  assert.equal(fs.readdirSync(places.desktop).length, 2);
  assert.equal(fs.readdirSync(places.apps).length, 1);
  if (mac) {
    const pins = () => execFileSync('defaults', ['read', places.dock, 'persistent-apps'], { encoding: 'utf8' });
    assert.equal(pins().match(/"file-label"/g).length, 1);
    const bundle = path.join(places.apps, 'AnimationFarm.app/Contents');
    execFileSync('plutil', ['-lint', path.join(bundle, 'Info.plist')]);
    execFileSync('sh', ['-n', path.join(bundle, 'MacOS/AnimationFarm')]);
    assert.equal(fs.readFileSync(path.join(bundle, 'Resources/icon.icns')).toString('latin1', 0, 4), 'icns');
    await removeShortcuts({ places, home });
    assert.doesNotMatch(pins(), /AnimationFarm/);
    assert.match(pins(), /Mail/);
  } else await removeShortcuts({ places, home });
  assert.deepEqual(fs.readdirSync(places.desktop), ['My notes.txt']);
  assert.deepEqual(fs.readdirSync(places.apps), []);
});

// Somebody who runs local/setup.mjs from the ZIP has no data folder until the writer is downloaded.
test('the shortcut can be added and removed before the data folder exists', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'no data '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'not there', 'AnimationFarm');
  const places = { desktop: path.join(root, 'Desktop'), apps: path.join(root, 'Apps') };
  for (const folder of Object.values(places)) fs.mkdirSync(folder);
  if (process.platform === 'darwin') {
    places.dock = path.join(root, 'bar.plist');
    fs.writeFileSync(places.dock, '<plist version="1.0"><dict><key>persistent-apps</key><array/></dict></plist>');
  }
  await addShortcuts({ places, home, node: process.execPath, app: path.resolve('.') });
  assert.equal(fs.readdirSync(places.apps).length, 1);
  fs.rmSync(home, { recursive: true, force: true });
  await removeShortcuts({ places, home });
  assert.deepEqual(fs.readdirSync(places.desktop), []);
  assert.deepEqual(fs.readdirSync(places.apps), []);
});

// Somebody who extracted the ZIP onto the desktop has a folder there with the name of the shortcut.
test(
  'on a Mac the shortcut goes beside a desktop folder with its name',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zip on desktop '));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const places = { desktop: path.join(root, 'Desktop'), apps: path.join(root, 'Apps') };
    places.dock = path.join(root, 'bar.plist');
    fs.writeFileSync(places.dock, '<plist version="1.0"><dict><key>persistent-apps</key><array/></dict></plist>');
    const folder = path.join(places.desktop, 'AnimationFarm');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'README.txt'), 'from the ZIP');
    fs.mkdirSync(places.apps);
    const home = path.join(root, 'home');
    for (let twice = 0; twice < 2; twice++)
      await addShortcuts({ places, home, node: process.execPath, app: path.resolve('.') });
    const shortcut = path.join(places.desktop, 'AnimationFarm.app');
    assert.equal(fs.readlinkSync(shortcut), path.join(places.apps, 'AnimationFarm.app'));
    assert.deepEqual(fs.readdirSync(places.desktop).sort(), ['AnimationFarm', 'AnimationFarm.app']);
    await removeShortcuts({ places, home });
    assert.deepEqual(fs.readdirSync(places.desktop), ['AnimationFarm']);
    assert.deepEqual(fs.readdirSync(folder), ['README.txt']);
  },
);

test('both commands bring the same Node.js, and nothing runs when only a part of the file arrives', () => {
  const [sh, ps] = ['sh', 'ps1'].map((end) => fs.readFileSync(`public/install.${end}`, 'utf8'));
  assert.equal(/^NODE=(v22\.\d+\.\d+)$/m.exec(sh)[1], /\$version = '(v[\d.]+)'/.exec(ps)[1]);
  assert.equal(sh.trim().split('\n').at(-1), 'main "$@"');
  assert.equal(ps.trim().split('\n').at(-1), 'Install-AnimationFarm');
});
