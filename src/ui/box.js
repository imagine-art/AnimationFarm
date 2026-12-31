// Screen 1. The script, the counter, and the look that was chosen.
import * as reel from '../conductor.js';
import { $, show } from './page.js';
import { startSeries } from './series.js';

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

export function startBox({ onMake, onChange, onPart, audio }) {
  const field = $('#script');
  let look = null; // until somebody chooses a category or a creator. 'film' when a video model makes the pictures
  let from = null; // that choice: { kind, id, look }
  let asIs = false; // true when an idea is read aloud as it is, and nobody writes a script from it
  let board;
  let clips; // only with the person's own audio
  let recording; // just the line lengths after a refresh, never the audio
  let better; // pictures that the connected AI chose. They are put in once, so a later swap by the person stays
  let timer;
  let boards = []; // the other parts of a series, so that their swapped pictures stay
  const series = startSeries({ onPart: changePart, canSaveAll: () => look !== 'film' && !audio() });

  // ---------- the words ----------
  function refresh() {
    clearTimeout(timer);
    const typed = field.value.trim();
    const text = series.cut(typed);
    const made = reel.makeBoard(text || BLANK, withOthers(board), audio(), recording);
    ({ board, clips } = made);
    board.part = series.labelOf(series.part);
    if (better && reel.usePictures(board, better)) better = null;
    const counted = typed && (asIs || !reel.isIdea({ words: typed })) ? count(typed, made.seconds) : '';
    if (made.seconds > LIMIT && counted !== $('#count').textContent) $('#heard').textContent = counted;
    $('#count').textContent = counted;
    $('#clear').hidden = !typed;
    onChange();
  }
  // A line can move to another part when the words change, and its pictures go with it.
  const withOthers = (own) =>
    boards.length ? { ...own, scenes: [own, ...boards].flatMap((one) => one?.scenes ?? []) } : own;
  function boardOf(i) {
    if (i === series.part) return board;
    return { ...reel.makeBoard(series.parts[i].text, withOthers(boards[i])).board, part: series.labelOf(i) };
  }
  function changePart(change) {
    const { part } = series;
    boards[part] = board;
    change();
    if (series.part !== part) {
      board = boards[series.part];
      recording = undefined;
      onPart(part + 1);
    }
    refresh();
    document.dispatchEvent(new Event('draftchange'));
  }
  function count(typed, seconds) {
    const { parts, total } = series;
    if (!parts.length && seconds > LIMIT)
      return `This is about ${Math.round(seconds / 60)} minutes. The reel will stop at 3 minutes.`;
    const words = typed.split(/\s+/).length;
    if (parts.length) return `${words} words, about ${Math.round(total / 60)} minutes in ${parts.length} parts`;
    return `${words} ${words === 1 ? 'word' : 'words'}, about ${Math.round(seconds)} seconds`;
  }
  // parts: the choices for a series from a draft, with the swapped pictures of every part
  function setScript(text, lengths, parts) {
    field.value = text;
    series.chosen = parts;
    boards = [];
    if (parts) {
      series.cut(text.trim());
      const open = (swaps, i) => reel.draftBoard({ script: series.parts[i].text, look, swaps, cuts: 2 });
      boards = parts.swaps.slice(0, series.parts.length).map((swaps, i) => (swaps.length ? open(swaps, i) : undefined));
      board = boards[series.part];
    }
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
    // Back to this screen, with everything kept.
    open() {
      show('write');
      field.focus();
    },
    // The words of this reel. In a series that is one part of what somebody wrote.
    get script() {
      return series.parts[series.part]?.text ?? field.value.trim();
    },
    get whole() {
      return field.value.trim();
    },
    get parts() {
      return series.parts;
    },
    nextPart: series.next,
    boardOf,
    get series() {
      const { chosen, parts } = series;
      return chosen && { ...chosen, swaps: parts.map(({ text }, i) => reel.swapsOf(text, boardOf(i))) };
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
      return asIs || series.parts.length > 0; // the last part can be as short as an idea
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
      return { ...reel.makeBoard(this.script || BLANK, { ...preview, scenes }, audio()).board, part: preview.part };
    },
    // A reel that was made keeps its own storyboard. The box continues from it, so swapped pictures stay.
    set board(next) {
      board = next;
    },
  };
}
