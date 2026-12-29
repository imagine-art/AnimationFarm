// "Open a file" under the script box: a Word document, a text file or subtitles. A file can also be dropped on the box.
import * as reel from '../conductor.js';
import { $, element, screen } from './page.js';
import { wordsFor } from './words.js';

export function startScriptFile({ box }) {
  const picker = $('#scriptfile');
  const note = $('#script-note');
  const place = $('#ask');
  let turn = 0;

  // A newer choice, or words that somebody types in the meantime, win over a file that is still being opened.
  function forget() {
    turn++;
    note.replaceChildren();
    note.hidden = true;
  }
  function say(...parts) {
    note.replaceChildren(...parts);
    note.hidden = false;
  }

  async function open(file) {
    forget();
    const mine = turn;
    say('Opening your script');
    try {
      const { text, cut } = await reel.openScript(file);
      if (mine !== turn || screen() !== 'write') return;
      const before = box.script;
      box.setScript(text); // clears the line below the box, because the words changed
      const name = element('bdi', {}, file.name);
      say(...(cut ? ['Only the start of ', name, ' fits here.'] : ['These are the words of ', name, '.']));
      if (before && before !== text) {
        const back = element('button', { className: 'link', type: 'button' }, 'Bring back my words');
        back.addEventListener('click', () => {
          box.setScript(before);
          $('#script').focus();
        });
        note.append(' ', back);
      }
      $('#script').scrollTop = 0;
    } catch (error) {
      if (mine === turn) say(wordsFor(error, 'SCRIPT_UNREADABLE'));
    }
  }

  $('#open-script').addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {
    const [file] = picker.files;
    picker.value = ''; // so that the same file can be chosen again
    if (file) open(file);
  });
  $('#script').addEventListener('input', forget);
  document.addEventListener('draftchange', forget);

  // Without this a browser leaves the page to show the file. Dragged words still go where they are dropped.
  const holdsFile = (event) => event.dataTransfer?.types.includes('Files');
  let depth = 0; // a drag enters every element inside the box, too
  const mark = (by) => place.classList.toggle('dropping', (depth = by && depth + by) > 0);
  place.addEventListener('dragenter', (event) => holdsFile(event) && mark(1));
  place.addEventListener('dragleave', (event) => holdsFile(event) && mark(-1));
  place.addEventListener('dragover', (event) => holdsFile(event) && event.preventDefault());
  place.addEventListener('drop', (event) => {
    if (!holdsFile(event)) return;
    event.preventDefault();
    mark(0);
    const [file] = event.dataTransfer.files;
    if (file) open(file);
  });
}
