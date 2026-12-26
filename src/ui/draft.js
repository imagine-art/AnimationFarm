// Keeps the whole editor draft across tabs and restarts, and brings it back.
import * as reel from '../conductor.js';
import { $ } from './page.js';

const WAIT = 500; // milliseconds after the last change
const LIVE_KEY = 'pedia.draft.live'; // same-tab sync cache
const CLEARED_KEY = 'pedia.draft.cleared'; // synchronous guard after Clear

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

function dropLive() {
  try {
    sessionStorage.removeItem(LIVE_KEY);
  } catch {
    // ignore
  }
}

function wasCleared() {
  try {
    const had = sessionStorage.getItem(CLEARED_KEY) === '1';
    if (had) sessionStorage.removeItem(CLEARED_KEY);
    return had;
  } catch {
    return false;
  }
}

function markCleared() {
  try {
    sessionStorage.setItem(CLEARED_KEY, '1');
  } catch {
    // ignore
  }
}

function clearClearedMark() {
  try {
    sessionStorage.removeItem(CLEARED_KEY);
  } catch {
    // ignore
  }
}

export async function startDraft({ box, music, captions, resume }) {
  let timer;
  let busy = false;
  let restoring = false;

  function notice(text) {
    const heard = $('#heard');
    if (heard) heard.textContent = text;
  }

  // Always consume the same-tab live cache and the clear marker.
  const live = readLive();
  const cleared = wasCleared();

  if (resume) {
    if (cleared) {
      // Reload right after Clear: wipe IDB and do not restore stale data.
      await reel.clearDraft().catch(() => {});
    } else {
      restoring = true;
      try {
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

          // If we restored from live cache, make sure IDB has it (tab-close safety).
          if (old === live) {
            await reel.keepDraft(old).catch(() => {});
          }
        }
      } finally {
        dropLive(); // ensure restore-triggered events never leave LIVE_KEY behind
        setTimeout(() => {
          restoring = false;
        }, 0);
      }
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
      await reel.keepDraft(reel.draftOf(state));
    } finally {
      busy = false;
    }
  }

  // Written only while leaving the page; the next load reads and removes it.
  function stash() {
    if (skip()) return;
    try {
      const state = snapshot();
      if (state.script) {
        clearClearedMark();
        writeLive(reel.draftOf(state));
      } else {
        writeLive(null);
        markCleared();
      }
    } catch {
      // ignore; IDB path still runs
    }
  }

  function soon() {
    if (restoring) return; // ignore events fired by the restore itself
    clearTimeout(timer);
    if (!skip() && !box.script) {
      save(); // clear durable IDB immediately; no debounce race on reload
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
      // Catch up IDB only; do not touch LIVE_KEY here.
      clearTimeout(timer);
      timer = setTimeout(save, WAIT);
    }
  });

  addEventListener('pagehide', () => {
    clearTimeout(timer);
    stash();
    save();
  });

  // bfcache (Back button) returns the document without running startDraft:
  // consume any leftover LIVE_KEY so leftovers checks stay empty.
  addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    readLive();
    wasCleared();
  });

  await reel.cleanupDrafts();
}