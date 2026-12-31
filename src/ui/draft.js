// Keep the active reel in this browser. Opening somebody else's link never replaces it.
import * as reel from '../conductor.js';
import { $ } from './page.js';

export async function startDraft({ box, music, voice, captions, resume }) {
  const note = $('#draft-note');
  const guest = () => document.body.classList.contains('guest') || location.hash.startsWith('#r=');
  const work = resume && (await reel.draft());
  // Firefox may have already filled the same words before IndexedDB opens. Restore their settings too.
  if (work && !guest() && (!box.whole || box.whole === work.script)) {
    box.board = reel.draftBoard(work);
    if (work.look) box.pick(work.look, work.from);
    box.setScript(work.script, work.recording, work.series);
    if (work.asIs) box.asIs = true;
    music.restore(work.mood);
    if (work.captions !== undefined) captions.restore(work.captions);
    $('#endline').checked = work.endLine;
    voice.restore(work.recording || work.voice === 'own' ? '' : work.voice);
    const files = [
      work.pictures && 'pictures',
      (work.voice === 'own' || work.recording) && 'narration',
      work.mood === 'own' && 'music',
    ].filter(Boolean);
    if (files.length) {
      note.textContent =
        'Draft restored. Choose your own ' + new Intl.ListFormat('en').format(files) + ' again to include them.';
      note.hidden = false;
    }
  }

  let timer;
  let dirty = false;
  let hadScript = Boolean(box.script);
  function save() {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    if (!box.script) {
      if (hadScript) reel.keepDraft(null);
      hadScript = false;
      note.hidden = true;
      return;
    }
    hadScript = true;
    const { board, series } = box;
    reel.keepDraft({
      script: box.whole,
      look: box.look,
      mood: music.mood,
      voice: voice.picked,
      from: box.from,
      asIs: box.asIs,
      captions: captions.picked,
      endLine: $('#endline').checked,
      recording: box.filming ? (box.clips?.map(({ audio }) => audio.duration) ?? box.recording) : undefined,
      pictures: series ? box.parts.some((_, i) => reel.hasUploads(box.boardOf(i))) : reel.hasUploads(board),
      series,
      swaps: series ? [] : reel.swapsOf(box.script, board),
      cuts: board.legacyScript === box.script ? undefined : 2,
    });
  }
  let look = box.look;
  let source = box.from?.id;
  function changed(event) {
    if (guest()) return;
    if (event?.type === 'stylechosen') {
      if (look === box.look && source === box.from?.id) return;
      look = box.look;
      source = box.from?.id;
    }
    dirty = true;
    clearTimeout(timer);
    if (box.script) timer = setTimeout(save, 500);
    else save();
  }
  for (const type of ['draftchange', 'stylechosen', 'musicchanged', 'voiceopened'])
    document.addEventListener(type, changed);
  $('#script').addEventListener('input', changed);
  document.addEventListener('visibilitychange', () => document.hidden && save());
  addEventListener('pagehide', save);
  // A pasted link in this tab can replace the words before the save timer fires. Save before openLink runs.
  addEventListener('hashchange', save);
  if (!resume && box.script) changed();
}
