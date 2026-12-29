// The music menu, its sample, the person's own track, and how loud the music and the sound effects are.
import * as reel from '../conductor.js';
import { $, element } from './page.js';
import { wordsFor } from './words.js';

const OWN = 'own';
const short = (name) => (name.length > 34 ? `${name.slice(0, 20)}…${name.slice(-12)}` : name);

export function startMusic({ look }) {
  const menu = $('#music');
  const button = $('#sample');
  const note = $('#musicnote');
  const picker = $('#musicfile');
  const other = $('#othertrack');
  const volumes = [...document.querySelectorAll('[data-level]')]; // one menu for the music, one for the sound effects
  let current;
  let used; // the choice in use. The menu goes back to it when no file is chosen
  let track; // the person's own: { audio, name }
  let turn = 0;
  let opened = true; // a promise while a file is being opened. It answers whether that worked

  function stop() {
    current?.close().catch(() => {});
    current = undefined;
    button.textContent = 'Play sample';
    button.disabled = menu.value === 'none';
  }
  // A volume that changes nothing cannot be chosen: without music, or in AI video, which has no sound effects.
  function fit() {
    for (const volume of volumes)
      volume.disabled = volume.dataset.level === 'music' ? used === 'none' : look() === 'film';
  }
  document.addEventListener('stylechosen', fit);
  for (const volume of volumes)
    volume.addEventListener('change', () => document.dispatchEvent(new Event('musicchanged')));

  button.addEventListener('click', async () => {
    if (current) return stop();
    let player;
    try {
      player = current = new AudioContext();
      button.textContent = 'Stop sample';
      const buffer = await reel.musicSample(look(), used, track?.audio);
      if (current !== player) return; // left this step or changed the music while it was rendering
      const source = player.createBufferSource();
      source.buffer = buffer;
      source.connect(player.destination);
      source.onended = () => {
        if (current === player) stop();
      };
      source.start();
    } catch {
      if (current !== player) return;
      stop();
      $('#heard').textContent = 'Could not play the music sample.';
    }
  });

  // problem: what went wrong with a file. It stays until something else is chosen.
  function explain(problem = '') {
    other.hidden = used !== OWN && !problem;
    other.textContent = track ? 'Choose another file' : 'Choose a file';
    if (problem) note.textContent = problem;
    else if (used === OWN)
      note.replaceChildren('Your reel uses ', element('bdi', {}, track.name), '. A link to it leaves this music out.');
    else note.textContent = '';
  }
  function use(mood) {
    used = menu.value = mood;
    turn++;
    opened = true;
    stop();
    fit();
    explain();
    document.dispatchEvent(new Event('musicchanged'));
  }
  menu.addEventListener('change', () => {
    if (menu.value !== OWN || track) return use(menu.value);
    menu.value = used; // until a file is open, the choice from before stays
    try {
      picker.showPicker();
    } catch {
      explain('Your browser opens files only from a button.');
    }
  });
  other.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {
    const [file] = picker.files;
    picker.value = ''; // so that the same file can be chosen again
    if (file) open(file);
  });
  function open(file) {
    const mine = ++turn;
    stop();
    note.textContent = 'Opening your music';
    opened = reel.openOwnMusic(file).then(
      (audio) => {
        if (mine !== turn) return false;
        track = { audio, name: short(file.name) };
        use(OWN);
        return true;
      },
      (error) => {
        if (mine !== turn) return false;
        console.error(error);
        opened = true;
        explain(wordsFor(error, 'MUSIC_UNREADABLE'));
        $('#options').open = true; // the line under the menu says what is wrong, so it has to be in sight
        menu.focus();
        return false;
      },
    );
  }

  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => document.hidden && stop());
  // A browser can restore the menu on reload, but it cannot restore the decoded file.
  // levels: only the volumes that are not normal. Leave it out to keep the volumes as they are.
  function restore(mood, levels) {
    for (const volume of levels ? volumes : []) {
      volume.value = levels[volume.dataset.level] ?? 'normal';
      if (volume.selectedIndex < 0) volume.value = 'normal';
    }
    const known = [...menu.options].some((option) => option.value === mood) && (mood !== OWN || track);
    use(known ? mood : 'auto');
  }
  restore(menu.value);
  const levels = () =>
    Object.fromEntries(volumes.filter((v) => v.value !== 'normal').map((v) => [v.dataset.level, v.value]));
  return {
    stop,
    restore,
    get mood() {
      return used;
    },
    get levels() {
      return levels();
    },
    // For the reel: { mood, track, levels }. track is there only while it is the choice.
    get chosen() {
      return { mood: used, track: used === OWN ? track : undefined, levels: levels() };
    },
    // Wait for this before using `chosen`. False when a file that was just chosen cannot be used.
    get opened() {
      return opened;
    },
  };
}
