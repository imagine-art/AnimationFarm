// Keeps the whole editor draft across tabs and restarts, and brings it back.
import * as reel from '../conductor.js';
import { $ } from './page.js';

const WAIT = 500; // milliseconds after the last change

export async function startDraft({ box, music, captions, resume }) {
  let timer;
  let busy = false;

  function notice(text) {
    const heard = $('#heard');
    if (heard) heard.textContent = text;
  }

  if (resume) {
    const saved = await reel.draft();
    const old = saved ?? (await reel.takeSessionDraft());
    if (old && old.script) {
      const { board, dropped } = reel.draftBoard(old);
      if (board) box.board = board;
      box.setScript(old.script);
      if (old.look) box.pick(old.look, old.from);
      music.restore(old.mood);
      if (old.captions) captions?.restore?.(old.captions);
      $('#endline').checked = old.endLine !== false;
      if (dropped) notice('Your own pictures are not kept in a draft. Choose them again.');
    }
  }

  function snapshot() {
    const board = box.board;
    return {
      script: box.script,
      look: box.look,
      from: box.from,
      mood: music.mood,
      board,
      captions: captions?.chosen ?? false,
      endLine: $('#endline').checked,
    };
  }

  async function save() {
    if (busy || document.body.classList.contains('guest') || location.hash.startsWith('#r=')) return;
    busy = true;
    try {
      const state = snapshot();
      if (!state.script) {
        await reel.clearDraft();
        return;
      }
      await reel.keepDraft(reel.draftOf(state));
    } finally {
      busy = false;
    }
  }

  function soon() {
    clearTimeout(timer);
    timer = setTimeout(save, WAIT);
  }

  document.addEventListener('draftchange', soon);
  document.addEventListener('stylechosen', soon);
  $('#script').addEventListener('input', soon);
  $('#endline').addEventListener('change', soon);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(timer);
      save();
    } else soon();
  });

  addEventListener('pagehide', () => {
    clearTimeout(timer);
    save();
  });

  await reel.cleanupDrafts();
}
