// The voice menu, the note under it, the person's own audio and the "Get more voices" dialog.
import * as reel from '../conductor.js';
import { $, PAGES, copy, element, openDialog, screen } from './page.js';
import { wordsFor } from './words.js';
import { startNarration } from './narration.js';

const COMMAND = 'node local/server.mjs';
const DEMO = location.protocol === 'file:'; // the one-file demo from vite.demo.config.js

const OWN = 'own';
// What the note adds while the editor listens to someone's own audio, and once it has. Otherwise the captions are timed
// from the pauses, as before.
const HEARD = { listening: ' Timing the captions to your words.', done: ' The captions follow your words.' };
const short = (name) => (name.length > 34 ? `${name.slice(0, 20)}…${name.slice(-12)}` : name);

export function startVoice({ script, onChange, beforeRecord }) {
  const menu = $('#voice');
  const note = $('#voicenote');
  const dialog = $('#voices');
  const picker = $('#ownfile');
  const choices = new Map();
  let able = { fast: false, megabytes: 0 };
  let used = ''; // the choice in use. The menu goes back to it when no file is chosen
  let touched = false;
  let turn = 0;
  let problem = ''; // why the last file cannot be used. It stays until something else is chosen
  let opened = true; // a promise while a file is being opened. It answers whether that worked
  let listening = null; // a promise while someone's own audio is being heard, so that the captions follow its words
  let follow = () => {}; // who wants to see how far that got
  let far = 0; // how far it got, from 0 to 1

  const chosen = () => choices.get(used);
  // These short clips come from our example reels. No model is needed to hear a voice.
  const preview = $('#hear-voice');
  let sample;
  function stopSample() {
    sample?.pause();
    sample = null;
    preview.textContent = 'Preview voice';
  }
  preview.addEventListener('click', async () => {
    if (sample) return stopSample();
    const audio = new Audio(`${import.meta.env.BASE_URL}voices/${chosen().id}.mp3`);
    sample = audio;
    preview.textContent = 'Stop preview';
    audio.onended = () => {
      if (sample === audio) stopSample();
    };
    try {
      await audio.play();
    } catch {
      if (sample !== audio) return;
      stopSample();
      note.textContent = 'Could not play the preview. You can still use this voice.';
    }
  });
  window.addEventListener('pagehide', stopSample);
  document.addEventListener('reelscreen', stopSample);
  document.addEventListener('visibilitychange', () => document.hidden && stopSample());
  function use(id) {
    stopSample();
    used = menu.value = id;
    turn++;
    problem = '';
    opened = true;
    onChange(); // the reel follows the length of someone's own audio, so it is timed again. This also calls explain()
    document.dispatchEvent(new Event('voiceopened'));
  }
  function explain() {
    const voice = chosen();
    preview.hidden = voice?.kind !== 'builtin' || opened !== true;
    $('#record-voice').disabled = opened !== true;
    $('#otherfile').hidden = voice?.kind !== OWN;
    if (opened !== true) note.textContent = 'Opening your file';
    else if (problem) note.textContent = problem;
    else if (voice?.kind === OWN)
      note.replaceChildren('Your reel uses ', element('bdi', {}, voice.name), '.', HEARD[voice.heard] ?? '');
    else if (voice && !reel.canRead({ text: script(), voice })) note.textContent = wordsFor({ code: 'NOT_ENGLISH' });
    else if (voice?.kind === 'builtin') {
      if (!able.megabytes) return (note.textContent = 'Free.');
      const size = able.saved ? 'Already saved in this browser' : `Downloads ${able.megabytes} MB the first time`;
      const speed = able.fast ? '. Some computers need 178 MB more.' : ', and is slow on this device.';
      note.textContent = `Free. ${size}${speed}`;
    } else note.textContent = DEMO ? 'The voice works in the full app. This demo file has music only.' : '';
  }
  async function fill() {
    if (DEMO) return explain();
    for (const voice of await reel.voices({ local: !PAGES })) {
      const id = `${voice.kind}/${voice.id}`;
      choices.set(id, voice);
      menu.add(new Option(voice.name, id), $(`option[value=${OWN}]`, menu)); // someone's own audio stays the last choice
    }
    explain();
  }
  document.addEventListener('reelscreen', async () => {
    if (screen() !== 'write') problem = '';
    if (screen() !== 'write' || chosen()?.kind !== 'builtin') return;
    able = await reel.canSpeak();
    if (chosen()?.kind === 'builtin') explain();
  });
  menu.addEventListener('change', () => {
    touched = true;
    if (menu.value !== OWN || choices.has(OWN)) return use(menu.value); // a recording cannot be picked again as a file
    menu.value = used; // until a file is open, the choice from before stays
    choose();
  });

  // ---------- the person's own audio ----------
  // The single-file demo has no external audio worklet.
  if (!DEMO) {
    startNarration({
      script,
      beforeOpen() {
        stopSample();
        beforeRecord();
      },
      keep(audio) {
        touched = true;
        choices.set(OWN, { kind: OWN, audio, name: 'your recording' });
        use(OWN);
        hear(choices.get(OWN));
      },
    });
  }
  function choose() {
    try {
      picker.showPicker();
    } catch {
      openDialog(dialog); // a browser that opens files only after pressing a button gets that button
    }
  }
  function open(file) {
    if (!file) return;
    stopSample();
    touched = true;
    dialog.close();
    const mine = ++turn;
    problem = '';
    opened = reel.openOwnAudio(file).then(
      (audio) => {
        if (mine !== turn) return false;
        choices.set(OWN, { kind: OWN, audio, name: short(file.name) });
        use(OWN);
        hear(choices.get(OWN));
        return true;
      },
      (error) => {
        if (mine !== turn) return false;
        console.error(error);
        opened = true;
        problem = wordsFor(error, 'AUDIO_UNREADABLE');
        explain();
        document.dispatchEvent(new Event('voiceerror'));
        return false;
      },
    );
    explain();
    document.dispatchEvent(new Event('voiceopening'));
  }
  // The editor listens on the device. Until it has heard the words, or when it can't, the captions are estimated.
  function hear(own) {
    own.heard = 'listening';
    far = 0;
    const done = reel
      .listen(own.audio, { onProgress: (k) => chosen() === own && follow((far = k)) })
      .then(
        () => (own.heard = 'done'),
        (error) => {
          console.warn('The captions are timed from the pauses:', error.code ?? error.message);
          own.heard = undefined;
        },
      )
      .then(() => {
        if (listening === done) [listening, follow] = [null, () => {}];
        if (chosen() === own) onChange(); // the board follows the heard words. This also calls explain()
      });
    listening = done;
    explain();
  }
  picker.addEventListener('change', () => {
    open(picker.files[0]);
    picker.value = ''; // so that the same file can be chosen again
  });
  for (const button of ['#otherfile', '#choosefile']) $(button).addEventListener('click', () => picker.click());
  dialog.addEventListener('dragover', (e) => e.preventDefault());
  dialog.addEventListener('drop', (e) => {
    e.preventDefault();
    open(e.dataTransfer.files[0]);
  });
  const filled = fill();
  // Some computers take long to say what they can do. Nothing waits for that.
  if (!DEMO)
    reel.canSpeak().then((can) => {
      able = can;
      onChange();
    });

  // ---------- more voices ----------
  if (!PAGES) {
    $('#morevoices').addEventListener('click', () => openDialog(dialog));
    $('#copycommand').addEventListener('click', async (e) => {
      if (await copy(COMMAND)) e.target.textContent = 'Copied';
    });
    dialog.addEventListener('close', () => ($('#copycommand').textContent = 'Copy the command'));
  }

  return {
    explain,
    // The voice of a style. Whoever chose one by hand keeps it.
    suit: ({ voice, speaker = '' }) =>
      filled.then(() => {
        if (touched) return;
        const all = [...choices].filter(([, { kind }]) => kind === 'builtin');
        const fits = all.find(([, { name }]) => name.toLowerCase().startsWith(speaker)) ?? all[0];
        use(voice === 'none' || !fits ? '' : fits[0]);
      }),
    // megabytes that the voice still has to download
    get download() {
      return chosen()?.kind === 'builtin' && !able.saved ? able.megabytes : 0;
    },
    stopSample,
    // What somebody chose by hand, or undefined while the style decides.
    get picked() {
      return touched ? used : undefined;
    },
    // Puts that choice back after a trip to another page, once the menu is full.
    restore: (id) =>
      filled.then(() => {
        if (touched || id === undefined || (id && !choices.has(id))) return;
        touched = true;
        used = menu.value = id;
        explain();
      }),
    get chosen() {
      return chosen();
    },
    // Wait for this before using `chosen`. False when a file that was just chosen cannot be used.
    get opened() {
      return opened;
    },
    // A promise while someone's own audio is being heard, otherwise null. onProgress hears how far it got, from 0 to 1.
    heard(onProgress) {
      if (chosen()?.kind !== OWN || !listening) return null;
      follow = onProgress;
      onProgress(far);
      return listening;
    },
  };
}
