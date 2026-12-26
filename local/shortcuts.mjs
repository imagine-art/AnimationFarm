// Puts the app on the desktop and in the list of apps, and pins it to the bar at the bottom where the system allows it.
// In:  { home, node, app }   the folder of the app, the Node.js that runs it, and its files
// Out: { desktop, apps, pinned }   pinned is false on Windows, which lets only the person pin something
// The places can be changed for tests.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';

const NAME = 'AnimationFarm';
const ID = 'art.imagine.animationfarm';
const ABOUT = 'Make short videos in the style of the creators you like';
const run = promisify(execFile);
const quiet = (...args) =>
  run(...args).then(
    ({ stdout }) => stdout.trim(),
    () => '',
  );

// ---------- icons ----------
// Both kinds of files may simply hold a PNG.
function icoOf(png) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); // an icon
  head.writeUInt16LE(1, 4); // with one picture. Its size stays 0, which stands for 256 pixels
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(head.length, 18);
  return Buffer.concat([head, png]);
}
function icnsOf(png) {
  const head = Buffer.alloc(16);
  head.write('icns', 0);
  head.writeUInt32BE(png.length + 16, 4);
  head.write('ic10', 8); // one picture of 1024 pixels
  head.writeUInt32BE(png.length + 8, 12);
  return Buffer.concat([head, png]);
}

// ---------- Mac ----------
const xml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const sh = (text) => `'${text.replaceAll("'", `'\\''`)}'`;
const plist = (entries) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
${entries.map(([key, value]) => `<key>${key}</key>${value}`).join('\n')}
</dict></plist>
`;
const string = (text) => `<string>${xml(text)}</string>`;
// Without the architectures a Mac with an Apple chip offers to install Rosetta for a script.
const INFO = plist([
  ['CFBundleName', string(NAME)],
  ['CFBundleIdentifier', string(ID)],
  ['CFBundleExecutable', string(NAME)],
  ['CFBundleIconFile', string('icon')],
  ['CFBundlePackageType', string('APPL')],
  ['CFBundleShortVersionString', string('1.0')],
  ['LSArchitecturePriority', '<array><string>arm64</string><string>x86_64</string></array>'],
  ['LSUIElement', '<true/>'],
]);

const mac = {
  places: () => ({
    desktop: path.join(os.homedir(), 'Desktop'),
    apps: path.join(os.homedir(), 'Applications'),
    dock: process.env.ANIMATIONFARM_DOCK || 'com.apple.dock', // the tests bring a list of their own
  }),
  async add({ node, app, desktop, apps, dock }) {
    const bundle = path.join(apps, `${NAME}.app`);
    fs.rmSync(bundle, { recursive: true, force: true });
    for (const name of ['MacOS', 'Resources']) fs.mkdirSync(path.join(bundle, 'Contents', name), { recursive: true });
    fs.writeFileSync(path.join(bundle, 'Contents/Info.plist'), INFO);
    const start = `#!/bin/sh\nexec ${sh(node)} ${sh(path.join(app, 'local/open.mjs'))}\n`;
    fs.writeFileSync(path.join(bundle, 'Contents/MacOS', NAME), start, { mode: 0o755 });
    const icon = icnsOf(fs.readFileSync(path.join(app, 'local/icon.png')));
    fs.writeFileSync(path.join(bundle, 'Contents/Resources/icon.icns'), icon);
    // The folder from the ZIP has the same name. Beside it, the shortcut is called AnimationFarm.app.
    let shortcut = path.join(desktop, NAME);
    if (fs.lstatSync(shortcut, { throwIfNoEntry: false })?.isSymbolicLink() === false) shortcut += '.app';
    if (fs.lstatSync(shortcut, { throwIfNoEntry: false })?.isSymbolicLink()) fs.rmSync(shortcut);
    if (!fs.existsSync(shortcut)) fs.symlinkSync(bundle, shortcut);
    const address = pathToFileURL(`${bundle}/`).href;
    if ((await quiet('defaults', ['read', dock, 'persistent-apps'])).includes(address)) return true;
    const file = `<key>file-data</key><dict><key>_CFURLString</key>${string(address)}<key>_CFURLStringType</key><integer>15</integer></dict>`;
    const tile = `<dict><key>tile-data</key><dict>${file}<key>file-label</key>${string(NAME)}</dict><key>tile-type</key><string>file-tile</string></dict>`;
    await run('defaults', ['write', dock, 'persistent-apps', '-array-add', tile]);
    if (dock === 'com.apple.dock') await quiet('killall', ['Dock']); // it reads its list again
    return true;
  },
  async remove({ home, desktop, apps, dock, name }) {
    for (const shortcut of [path.join(desktop, name), path.join(desktop, `${name}.app`)])
      if (fs.lstatSync(shortcut, { throwIfNoEntry: false })?.isSymbolicLink()) fs.rmSync(shortcut);
    fs.rmSync(path.join(apps, `${name}.app`), { recursive: true, force: true });
    fs.mkdirSync(home, { recursive: true }); // somebody who set up the ZIP may not have this folder yet
    const copy = path.join(home, 'dock.plist');
    await run('defaults', ['export', dock, copy]);
    await run('plutil', ['-convert', 'xml1', copy]);
    for (let at = 0; ; at++) {
      const tile = await quiet('plutil', ['-extract', `persistent-apps.${at}`, 'xml1', '-o', '-', copy]);
      if (!tile) break;
      if (!tile.includes(`${name}.app/`)) continue;
      await run('plutil', ['-remove', `persistent-apps.${at}`, copy]);
      await run('defaults', ['import', dock, copy]);
      if (dock === 'com.apple.dock') await quiet('killall', ['Dock']);
      break;
    }
    fs.rmSync(copy, { force: true });
  },
};

// ---------- Windows ----------
// The values travel as variables, so that no name of a folder can turn into a command.
const powershell = (command, env = {}) =>
  run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    env: { ...process.env, ...env },
    windowsHide: true,
  }).then(({ stdout }) => stdout.trim());
const folderOf = (name) => powershell(`[Environment]::GetFolderPath('${name}')`);
const LINK = `$ErrorActionPreference = 'Stop'
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($env:CFP_LINK)
$link.TargetPath = $env:CFP_NODE
$link.Arguments = '"' + $env:CFP_OPEN + '"'
$link.WorkingDirectory = $env:CFP_HOME
$link.IconLocation = $env:CFP_ICON
$link.Description = $env:CFP_ABOUT
$link.WindowStyle = 7
$link.Save()`;

const windows = {
  places: async () => ({ desktop: await folderOf('Desktop'), apps: await folderOf('Programs') }),
  async add({ home, node, app, desktop, apps }) {
    fs.mkdirSync(home, { recursive: true }); // the ZIP runs from a folder of its own, so this one may not be there
    const icon = path.join(home, 'icon.ico');
    fs.writeFileSync(icon, icoOf(fs.readFileSync(path.join(app, 'local/icon-256.png'))));
    for (const folder of [desktop, apps]) {
      fs.mkdirSync(folder, { recursive: true });
      await powershell(LINK, {
        CFP_LINK: path.join(folder, `${NAME}.lnk`),
        CFP_NODE: node,
        CFP_OPEN: path.join(app, 'local', 'open.mjs'),
        CFP_HOME: home,
        CFP_ICON: icon,
        CFP_ABOUT: ABOUT,
      });
    }
    return false;
  },
  async remove({ desktop, apps, name }) {
    for (const folder of [desktop, apps]) fs.rmSync(path.join(folder, `${name}.lnk`), { force: true });
  },
};

// ---------- Linux ----------
const FILE = 'animationfarm.desktop';
// The file is read twice: first as text, where \\ means \, and then as a command, where \ protects these letters.
const SAFE = { '"': String.raw`\\"`, '`': '\\\\`', $: String.raw`\\$`, '\\': String.raw`\\\\`, '%': '%%' };
const quoted = (text) => `"${text.replace(/["`$\\%]/g, (letter) => SAFE[letter])}"`;
const FAVOURITES = ['org.gnome.shell', 'favorite-apps'];
const favourites = async () => [...(await quiet('gsettings', ['get', ...FAVOURITES])).matchAll(/'([^']+)'/g)];
const pin = (names) => quiet('gsettings', ['set', ...FAVOURITES, `[${names.map((name) => `'${name}'`).join(', ')}]`]);

const linux = {
  places: async () => ({
    bar: true,
    desktop: (await quiet('xdg-user-dir', ['DESKTOP'])) || path.join(os.homedir(), 'Desktop'),
    apps: path.join(process.env.XDG_DATA_HOME ?? path.join(os.homedir(), '.local/share'), 'applications'),
  }),
  async add({ node, app, desktop, apps, bar }) {
    const text = `[Desktop Entry]
Type=Application
Name=${NAME}
Comment=${ABOUT}
Exec=${quoted(node)} ${quoted(path.join(app, 'local/open.mjs'))}
Icon=${path.join(app, 'local/icon.png')}
Terminal=false
Categories=AudioVideo;Video;
`;
    fs.mkdirSync(apps, { recursive: true });
    fs.writeFileSync(path.join(apps, FILE), text, { mode: 0o755 });
    if (fs.existsSync(desktop)) {
      fs.writeFileSync(path.join(desktop, FILE), text, { mode: 0o755 });
      await quiet('gio', ['set', path.join(desktop, FILE), 'metadata::trusted', 'true']); // or GNOME asks first
    }
    const names = bar ? (await favourites()).map(([, name]) => name) : [];
    if (!names.length) return false; // another desktop than GNOME
    if (!names.includes(FILE)) await pin([...names, FILE]);
    return (await favourites()).some(([, name]) => name === FILE);
  },
  async remove({ desktop, apps, bar, name }) {
    const file = `${name.toLowerCase()}.desktop`;
    for (const folder of [desktop, apps]) fs.rmSync(path.join(folder, file), { force: true });
    const names = bar ? (await favourites()).map(([, name]) => name) : [];
    if (names.includes(file)) await pin(names.filter((item) => item !== file));
  },
};

const system = { darwin: mac, win32: windows }[process.platform] ?? linux;
export async function addShortcuts({ places, ...app }) {
  const { desktop, apps, ...more } = { ...(places ?? (await system.places())) };
  return { desktop, apps, pinned: await system.add({ ...app, desktop, apps, ...more }) };
}
export const removeShortcuts = async ({ places, home, previous = false }) =>
  system.remove({ home, name: previous ? 'CreativeFarmPedia' : NAME, ...(places ?? (await system.places())) });
