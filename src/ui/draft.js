// Keeps the whole editor draft across tabs and restarts, and brings it back.
import * as reel from '../conductor.js';
import { $ } from './page.js';

const WAIT = 500; // milliseconds after the last change
const LIVE_KEY = 'pedia.draft.live'; // same-tab sync cache

function readLive() {
  try {
    const raw = sessionStorage.getItem(LIVE_KEY);
    return raw ? JSON.parse(raw) : null;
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
    // quota/unavailable — ignore; IDB write still runs
  }
}

export async function startDraft({ box, music, captions, resume }) {
  let timer;
  let busy = false;

  function notice(text) {
    const heard = $('#heard');
    if (heard) heard.textContent = text;
  }

  if (resume) {
    // Prefer same-tab live cache, then durable IDB, then one-time legacy draft.
    const live = readLive();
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
      // If we restored from the live cache and the previous save's IDB write
      // may not have completed before navigation, schedule a save so IDB
      // catches up on the next tick.
      if (old === live) soon();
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
        writeLive(null);
        await reel.clearDraft();
        return;
      }
      const draft = reel.draftOf(state);
      writeLive(draft); // belt-and-braces for pagehide/visibilitychange
      await reel.keepDraft(draft);
    } finally {
      busy = false;
    }
  }

  function soon() {
    // Sync cache so same-tab navigation never loses the draft while the
    // debounced IDB write waits.
    if (!skip()) {
      try {
        const state = snapshot();
        writeLive(state.script ? reel.draftOf(state) : null);
      } catch {
        // ignore — IDB path still runs
      }
    }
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