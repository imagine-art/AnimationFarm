// "Set it up on my computer": the way from the website to the same video in the app on somebody's own computer.
import * as reel from '../conductor.js';
import { $, PAGES, copy, element, openDialog } from './page.js';
import { boardOf } from './tiles.js';

const DOES = 'It installs the app, starts it, opens it and puts a shortcut on your desktop';
const THEN = 'Then it downloads the free writer, 3.4 GB. Nothing needs your password.';
const at = (file) => new URL(file, location.origin + location.pathname).href;
const shell = () => `curl -fsSL ${at('install.sh')} | sh`;
const SYSTEMS = {
  mac: {
    name: 'Mac',
    first: 'Open Terminal: press ⌘ and Space, type Terminal and press Enter.',
    command: shell,
    does: `${DOES} and in the Dock. ${THEN}`,
  },
  windows: {
    name: 'Windows',
    first: 'Open PowerShell: press the Windows key, type PowerShell and press Enter.',
    command: () => `irm ${at('install.ps1')} | iex`,
    does: `${DOES}. ${THEN} Windows lets only you pin it: right-click the shortcut and choose Pin to taskbar.`,
  },
  linux: {
    name: 'Linux',
    first: 'Open a terminal.',
    command: shell,
    does: `${DOES}. On Ubuntu it is pinned too. ${THEN}`,
  },
};
function systemHere() {
  const name = navigator.userAgentData?.platform || navigator.platform || '';
  if (/win/i.test(name)) return 'windows';
  return /linux/i.test(name) && !/android/i.test(navigator.userAgent) ? 'linux' : 'mac';
}

export function startDesktop({ box, source, music, voice, captions }) {
  if (!PAGES) return;
  const button = $('#copyall');
  function show(id) {
    const { first, command, does } = SYSTEMS[id];
    $('#terminal').textContent = first;
    $('#command').textContent = command();
    $('#setup-does').textContent = does;
    button.textContent = 'Copy the command';
  }
  const mine = systemHere();
  $('#systems').append(
    ...Object.entries(SYSTEMS).map(([id, { name }]) => {
      const choice = element('input', { type: 'radio', name: 'system', value: id, checked: id === mine });
      choice.addEventListener('change', () => show(id));
      return element('label', {}, choice, element('span', {}, name));
    }),
  );
  show(mine);
  button.addEventListener('click', async () => {
    button.textContent = (await copy($('#command').textContent)) ? 'Copied' : 'Select the command and copy it';
  });
  // The words travel in the part of the address after #, which a browser sends to nobody.
  const link = $('#open-there');
  const port = $('#app-port');
  // Match the range in local/server.mjs without probing other programs on the computer.
  for (let n = 4321; n <= 4330; n++) port.add(new Option(String(n), String(n)));
  port.addEventListener('change', () => (link.port = port.value));
  return async function openDesktop(mode) {
    const { script, look } = box;
    const target = new URL(boardOf(source.shown), link.origin);
    target.searchParams.set('mode', mode);
    const picked = voice.picked;
    if (picked === '' || picked?.startsWith('builtin/')) target.searchParams.set('voice', picked);
    target.port = port.value;
    target.hash = await reel.startLink({
      script,
      look,
      talk: Boolean(box.board.speakers),
      mood: music.mood,
      captions: captions.picked,
      endLine: $('#endline').checked,
    });
    link.href = target.href;
    openDialog($('#desktop'));
  };
}
