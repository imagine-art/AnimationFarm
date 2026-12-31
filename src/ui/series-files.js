// Makes every part of a series, one after the other, and saves each of them to the downloads.
import * as reel from '../conductor.js';
import { keepAwake } from './awake.js';
import { $, element, openDialog } from './page.js';
import { timeLabel } from './timeline.js';
import { wordsFor } from './words.js';

// settings() answers { look, voice, mood, track, endLine, captions }
export function startSeriesFiles({ box, settings }) {
  const dialog = $('#series-dialog');
  const say = $('#series-say');
  const again = $('#series-again');
  let rows = [];
  let job;

  function open() {
    rows = box.parts.map(({ seconds }, i) => {
      const state = element('span', { className: 'state' }, 'Waiting');
      const name = `Part ${i + 1} · ${timeLabel(Math.round(seconds))}`;
      return { i, state, item: element('li', {}, element('span', {}, name), state) };
    });
    $('#series-files').replaceChildren(...rows.map(({ item }) => item));
    openDialog(dialog, () => !job); // a click beside it must not stop the work
    run();
  }

  async function run() {
    const mine = (job = new AbortController());
    const { signal } = mine;
    const chosen = settings();
    const letGo = keepAwake();
    again.hidden = true;
    let row;
    try {
      for (row of rows.filter(({ url }) => !url)) {
        say.textContent = `Making part ${row.i + 1} of ${rows.length}. Keep this tab open.`;
        row.state.textContent = 'Preparing';
        await make(row, chosen, signal);
      }
      say.textContent = `${rows.length === 2 ? 'Both' : `All ${rows.length}`} parts are in your downloads. If one is missing, your browser may have blocked it. Save it again here.`;
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      row.state.textContent = 'Not finished';
      say.textContent = wordsFor(error) ?? `Part ${row.i + 1} did not finish. Close other tabs and try again.`;
      again.hidden = false;
      again.focus();
    } finally {
      letGo();
      if (job === mine) job = undefined;
    }
  }

  async function make(row, { voice, ...look }, signal) {
    const step = (words) => (k) => {
      if (!signal.aborted) row.state.textContent = `${words}, ${Math.round(k * 100)}%`;
    };
    let board = box.boardOf(row.i);
    let clips;
    let long = false;
    await reel.prepare(board, [look.look]);
    signal.throwIfAborted();
    if (voice) {
      if (!reel.canRead({ text: box.parts[row.i].text, voice }))
        throw Object.assign(new Error(), { code: 'NOT_ENGLISH' });
      const onProgress = step('Voice');
      onProgress(0);
      const read = await reel.addVoice(board, voice, { signal, onProgress }).catch((error) => {
        if (error.code === 'VOICE_FAILED') error.code = 'SERIES_VOICE'; // there is no reel here that goes on without it
        throw error;
      });
      signal.throwIfAborted();
      ({ board, clips } = read);
      long = read.seconds > board.duration + 0.5;
    }
    const { blob, name } = await reel.saveReel({ ...look, board, clips, signal, onProgress: step('Saving') });
    signal.throwIfAborted();
    row.url = URL.createObjectURL(blob);
    const link = element('a', { href: row.url, download: name }, 'Save again');
    link.setAttribute('aria-label', `Save part ${row.i + 1} again`);
    row.state.replaceChildren(long ? 'Saved up to 3 minutes. Choose shorter parts. ' : 'Saved. ', link);
    link.click();
  }

  again.addEventListener('click', run);
  dialog.addEventListener('close', () => {
    job?.abort();
    job = undefined;
    const urls = rows.map(({ url }) => url).filter(Boolean);
    setTimeout(() => urls.forEach((url) => URL.revokeObjectURL(url)), 60_000); // the last download may still be reading
    rows = [];
  });
  return open;
}
