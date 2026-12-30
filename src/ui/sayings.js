// The "How to say it" dialog. Every change is kept at once, for all videos made in this browser.
import * as reel from '../conductor.js';
import { $, element, openDialog } from './page.js';
import { wordsFor } from './words.js';

// download: how many megabytes the voice still needs
export function startSayings({ script, voice, beforeHear, download }) {
  const dialog = $('#sayings');
  const list = $('#sayinglist');
  const note = $('#sayingnote');
  const hints = $('#guesses');
  let hearing; // { stop() } while a word is read

  const rows = () => [...list.children].map((row) => ({ row, word: $('.word', row), say: $('.say', row) }));
  function keep() {
    const kept = reel.keepSayings(rows().map(({ word, say }) => ({ word: word.value, say: say.value })));
    if (!kept) note.textContent = 'This browser cannot store the words. They are gone when you close the page.';
  }
  function add({ word = '', say = '' } = {}) {
    const field = (name, label, value, placeholder) =>
      element('input', {
        className: name,
        value,
        placeholder,
        maxLength: 60,
        ariaLabel: label,
        autocomplete: 'off',
        spellcheck: false,
        oninput: keep,
      });
    const written = field('word', 'Word in your script', word, 'Nguyen');
    const said = field('say', 'Say it like', say, 'win');
    const listen = element('button', { className: 'link listen' }, 'Listen');
    const remove = element('button', { className: 'link', ariaLabel: `Remove ${word || 'this word'}` }, 'Remove');
    const row = element('div', { className: 'saying' }, written, said, listen, remove);
    listen.addEventListener('click', () => hear(listen, said.value.trim() || written.value.trim()));
    remove.addEventListener('click', () => {
      const next = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      keep();
      (next ? $('.word', next) : $('#addsaying')).focus();
    });
    list.append(row);
    return row;
  }

  async function hear(button, text) {
    const again = hearing?.button === button;
    hearing?.stop();
    if (again) return;
    if (!text) return (note.textContent = 'Write a word first.');
    beforeHear();
    const job = new AbortController();
    const player = new AudioContext(); // opened in the click, or the browser stays silent
    const mine = (hearing = {
      button,
      stop() {
        job.abort();
        player.close().catch(() => {});
        button.textContent = 'Listen';
        if (hearing === mine) hearing = undefined;
      },
    });
    button.textContent = 'Stop';
    const size = download();
    note.textContent = size ? `Downloading the voice, ${size} MB. Only the first time.` : 'Reading';
    try {
      const { audio } = await reel.hear({ text, voice: voice(), signal: job.signal });
      if (hearing !== mine) return;
      note.textContent = '';
      const source = new AudioBufferSourceNode(player, { buffer: audio });
      source.connect(player.destination);
      source.onended = () => mine.stop();
      source.start();
    } catch (error) {
      if (hearing !== mine) return;
      console.error(error);
      mine.stop();
      note.textContent = wordsFor(error, 'VOICE_FAILED');
    }
  }

  async function hint() {
    hints.hidden = true;
    if (voice()?.kind !== 'builtin') return; // we only know what is in the dictionary of our own voices
    const found = await reel.guesses({ text: script() });
    const taken = rows().map(({ word }) => word.value.trim().toLowerCase());
    const fresh = found.filter((word) => !taken.includes(word.toLowerCase()));
    if (!fresh.length) return;
    hints.replaceChildren('The voice has to guess these: ');
    for (const word of fresh) {
      const button = element('button', { className: 'link' }, element('bdi', {}, word));
      button.addEventListener('click', () => {
        const empty = rows().find((r) => !r.word.value.trim() && !r.say.value.trim());
        empty?.row.remove();
        const row = add({ word });
        button.remove();
        if (!$('button', hints)) hints.hidden = true;
        $('.say', row).focus();
      });
      hints.append(button, ' ');
    }
    hints.hidden = false;
  }

  $('#fixwords').addEventListener('click', () => {
    note.textContent = '';
    list.replaceChildren();
    const known = reel.sayings();
    for (const saying of known.length ? known : [{}]) add(saying);
    openDialog(dialog);
    hint();
  });
  $('#addsaying').addEventListener('click', () => $('.word', add()).focus());
  dialog.addEventListener('close', () => hearing?.stop());
}
