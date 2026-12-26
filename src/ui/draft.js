// Keeps the whole editor draft across tabs and restarts, and brings it back.
import * as reel from '../conductor.js';
import { $ } from './page.js';

const WAIT = 500; // milliseconds after the last change
const LIVE_KEY = 'pedia.draft.live'; // same-tab sync cache

function readLive() {
  try {
    const raw = sessionStorage.getItem(LIVE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(LIVE_KEY); // consume so it never lingers
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeLive(draft) {
  try {
    if (draft && draft.script) {
      sessionStorage.setItem(LIVE_KEY, JSON.stringify(draft));
    } else {
      sessionStorage.removeItem(LIVE_KEY);
    }
  } catch {
    // ignore quota/unavailable; IDB path still runs
  }
}

export async function startDraft({ box, music, captions, resume }) {
  let timer;
  let busy = false;

  function notice(text) {
    const heard = $('#heard');
    if (heard) heard.textContent = text;
  }

  // Always consume the same-tab live cache (even if this is a fresh start),
  // so it can never show up as a leftover after an OAuth/OpenRouter return.
  const live = readLive();

  if (resume) {
    // Prefer same-tab live cache, then durable IDB, then one-time legacy draft.
    let old = live;
    if (!old) old = await reel.draft();
    if (!old) old = await reel.takeSessionDraft();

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

  function skip() {
    return (
      document.body.classList.contains('guest') ||
      location.hash.startsWith('#r=')
    );
  }

  async function save() {
    if (busy || skip()) return;
    busy = true;
    try {
      const state = snapshot();
      if (!state.script) {
        await reel.clearDraft();
        return;
      }
      // Durable IDB only; same-tab cache is written synchronously in soon().
      await reel.keepDraft(reel.draftOf(state));
    } finally {
      busy = false;
    }
  }

  function soon() {
    if (!skip()) {
      try {
        const state = snapshot();
        writeLive(state.script ? reel.draftOf(state) : null);
      } catch {
        // ignore; IDB still catches up below
      }
    }
    clearTimeout(timer);
    // If the script is cleared, clear the durable draft right away instead of
    // waiting for the debounce — prevents a reload from restoring stale IDB data.
    if (!skip() && !box.script) {
      save();
    } else {
      timer = setTimeout(save, WAIT);
    }
  }

  document.addEventListener('draftchange', soon);
  document.addEventListener('stylechosen', soon);
  $('#script').addEventListener('input', soon);
  $('#endline').addEventListener('change', soon);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(timer);
      save();
    } else {
      // Catch up IDB only; do NOT touch LIVE_KEY here or it lingers after OpenRouter.
      clearTimeout(timer);
      timer = setTimeout(save, WAIT);
    }
  });

  addEventListener('pagehide', () => {
    clearTimeout(timer);
    save();
  });

  // bfcache (Back button) restores the document without running startDraft:
  // consume any leftover LIVE_KEY so leftovers checks stay empty.
  addEventListener('pageshow', (event) => {
    if (event.persisted) readLive();
  });

  await reel.cleanupDrafts();
}