// Screen 1. The script, the counter, and the look that was chosen.
import * as reel from '../conductor.js';
import { $, show } from './page.js';

// The names of their categories in the directory.
const NAMES = {
  toy: 'Toy worlds',
  clay: 'Claymation',
  paper: 'Paper cutouts',
  cartoon: 'Cartoons',
  stickman: 'Stickman',
  chalk: 'Chalkboard',
  pixel: 'Pixel art',
};
export const LOOKS = Object.keys(NAMES)
  .filter(reel.canDraw)
  .map((id) => ({ id, name: NAMES[id] }));
const BLANK = 'Your video.'; // a storyboard always has a line
const LIMIT = 180; // seconds

export function startBox({ onMake, onChange, audio }) {
  const field = $('#script');
  let look = null; // until somebody chooses a category or a creator. 'film' when a video model makes the pictures
  let from = null; // that choice: { kind, id, look }
  let asIs = false; // true when an idea is read aloud as it is, and nobody writes a script from it
  let board;
  let clips; // only with the person's own audio
  let recording; // just the line lengths after a refresh, never the audio
  let talk = false; // true when two people in the script talk to each other
  let better; // pictures that the connected AI chose. They are put in once, so a later swap by the person stays
  let timer;

  // ---------- the words ----------
  function refresh() {
    clearTimeout(timer);
    const typed = field.value.trim();
    const made = reel.makeBoard(typed || BLANK, board, audio(), recording, talk);
    ({ board, clips } = made);
    if (better && reel.usePictures(board, better)) better = null;
    const counted = typed && (asIs || !reel.isIdea({ words: typed })) ? count(typed, made) : '';
    if ((made.seconds > LIMIT || made.dropped) && counted !== $('#count').textContent)
      $('#heard').textContent = counted;
    $('#count').textContent = counted;
    $('#clear').hidden = !typed;
    onChange();
  }
  function count(typed, { seconds, dropped }) {
    if (dropped)
      return `A conversation can have 40 lines. The last ${dropped === 1 ? 'one is' : `${dropped} are`} left out.`;
    if (seconds > LIMIT) return `This is about ${Math.round(seconds / 60)} minutes. The reel will stop at 3 minutes.`;
    const said = board.speakers ? board.scenes.map((scene) => scene.line).join(' ') : typed;
    const words = said.split(/\s+/).length;
    return `${words} ${words === 1 ? 'word' : 'words'}, about ${Math.round(seconds)} seconds`;
  }
  function setScript(text, lengths) {
    field.value = text;
    recording = lengths;
    asIs = Boolean(lengths);
    refresh();
    document.dispatchEvent(new Event('draftchange'));
  }
  document.addEventListener('voiceopened', () => {
    if (!recording) return;
    recording = undefined;
    refresh();
  });
  field.addEventListener('input', () => {
    recording = undefined;
    asIs = false;
    clearTimeout(timer);
    timer = setTimeout(refresh, 250);
  });
  $('#clear').addEventListener('click', () => {
    talk = false;
    setScript('');
    field.focus();
  });

  // ---------- the look ----------
  // choice: the category or creator that it belongs to. Somebody who only tries another look beside the finished reel
  // still has that choice when they come back to its look.
  function pick(id, choice = null) {
    if (id !== 'film' && !LOOKS.some((entry) => entry.id === id)) return;
    if (choice) from = { kind: choice.kind, id: choice.id, look: id };
    look = id;
    document.dispatchEvent(new Event('stylechosen'));
  }

  $('#make').addEventListener('click', () => {
    refresh();
    onMake();
  });

  return {
    refresh,
    setScript,
    pick,
    // Someone pressed Create video in the directory. Answers false when the link is damaged.
    async startFrom(hash) {
      const start = await reel.openLink(hash);
      if (!start) return false;
      talk = Boolean(start.board.speakers);
      setScript(start.script);
      pick(start.look);
      return start;
    },
    usePictures(found) {
      better = found;
      refresh();
    },
    begin() {
      refresh();
    },
    get talk() {
      return talk;
    },
    set talk(on) {
      talk = on;
      refresh();
      document.dispatchEvent(new Event('draftchange'));
    },
    // Back to this screen, with everything kept.
    open() {
      show('write');
      field.focus();
    },
    get script() {
      return field.value.trim();
    },
    get look() {
      return look;
    },
    get from() {
      return from?.look === look ? from : null;
    },
    get filming() {
      return look === 'film';
    },
    get asIs() {
      return asIs;
    },
    set asIs(value) {
      asIs = value;
      refresh();
      document.dispatchEvent(new Event('draftchange'));
    },
    get board() {
      return board;
    },
    get clips() {
      return clips;
    },
    get recording() {
      return recording;
    },
    // A slow voice can shorten the preview. Preserve edits on either side of the cutoff.
    draft(preview) {
      if (preview.scenes.length >= board.scenes.length) return preview;
      const scenes = [...preview.scenes, ...board.scenes.slice(preview.scenes.length)];
      return reel.makeBoard(field.value.trim() || BLANK, { ...preview, scenes }, audio(), null, talk).board;
    },
    // A reel that was made keeps its own storyboard. The box continues from it, so swapped pictures stay.
    set board(next) {
      board = next;
      talk = Boolean(next.speakers);
    },
  };
}
