// A long script as a series of reels: the panel under the script, and which part comes next.
import * as reel from '../conductor.js';
import { $ } from './page.js';
import { timeLabel } from './timeline.js';

const LONG = 90; // seconds. A script that is longer than this can become a series
const OFF = { seconds: 0, part: 0, shown: true };

// onPart(change): the person chose something here. change() puts it into effect.
export function startSeries({ onPart, canSaveAll }) {
  const panel = $('#series');
  const toggle = $('#series-on');
  const length = $('#series-length');
  const menu = $('#series-part');
  const shown = $('#series-shown');
  const all = $('#series-all');
  const next = $('#next-part');
  let parts = []; // [{ text, seconds }], or empty while the script is one reel
  let part = 0;
  let total = 0; // seconds of the whole script
  let before; // what the parts were made from

  function cut(script) {
    const key = `${toggle.checked && length.value} ${script}`;
    if (key !== before) {
      before = key;
      const found = reel.partsOf(script, Number(length.value));
      total = found.reduce((sum, { seconds }) => sum + seconds, 0);
      parts = toggle.checked && total > LONG && found.length > 1 ? found : [];
      part = Math.max(0, Math.min(part, parts.length - 1));
    }
    draw();
    return parts[part]?.text ?? script;
  }
  function draw() {
    panel.hidden = total <= LONG;
    $('#series-choices').hidden = !toggle.checked;
    $('#series-note').textContent = !toggle.checked
      ? 'Nothing is cut off, and no sentence is split.'
      : parts.length
        ? ''
        : 'With this length, the whole script fits in one reel.';
    $('#series-parts').hidden = !parts.length;
    menu.replaceChildren(
      ...parts.map(({ text, seconds }, i) => {
        const words = text.split(/\s+/).slice(0, 5).join(' ').slice(0, 32);
        const label = `Part ${i + 1} of ${parts.length} · ${timeLabel(Math.round(seconds))} · ${words}…`;
        return new Option(label, String(i), false, i === part);
      }),
    );
    all.textContent = `Make and save ${parts.length === 2 ? 'both' : `all ${parts.length}`} parts`;
    all.hidden = !parts.length || !canSaveAll();
    next.hidden = part + 1 >= parts.length;
    next.textContent = `Make part ${part + 2} of ${parts.length}`;
  }
  toggle.addEventListener('change', () => onPart(() => (part = 0)));
  length.addEventListener('change', () => onPart(() => (part = 0)));
  menu.addEventListener('change', () => onPart(() => (part = Number(menu.value))));
  shown.addEventListener('change', () => onPart(() => {}));
  document.addEventListener('stylechosen', draw);

  return {
    cut,
    next: () => onPart(() => part++),
    get parts() {
      return parts;
    },
    get part() {
      return part;
    },
    get total() {
      return total;
    },
    // What the storyboard of a part says about itself.
    labelOf: (i) => (parts.length ? { number: i + 1, of: parts.length, shown: shown.checked } : undefined),
    // The choices, for the draft. Nothing while it is off.
    get chosen() {
      return parts.length ? { seconds: Number(length.value), part, shown: shown.checked } : undefined;
    },
    set chosen(choice) {
      const known = [...length.options].some(({ value }) => Number(value) === choice?.seconds);
      const { seconds, part: at, shown: label } = known ? choice : OFF;
      toggle.checked = known;
      if (known) length.value = String(seconds);
      part = at;
      shown.checked = label;
      before = undefined;
    },
  };
}
