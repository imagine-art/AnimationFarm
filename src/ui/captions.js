// How the captions look: the switch on the export step, the ready-made styles under it and a menu for each part.
import { CAPTION_PRESETS } from '../conductor.js';
import { $, element } from './page.js';

const PARTS = ['position', 'size', 'colour', 'background', 'effect', 'letters'];
const menu = (part) => $(`#caption-${part}`);

export function startCaptions() {
  let tell;
  let explicit = false;
  const toggle = $('#captions');
  const buttons = CAPTION_PRESETS.map(({ label, choice }) =>
    element('button', { onclick: () => (set(choice), tell?.()) }, label),
  );
  const row = $('#caption-presets');
  row.append(...buttons);
  // On a phone the row can cut a button off. Not while a finger is still on it, or the press would miss.
  const show = ({ target }) =>
    target.matches('button') && target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  row.addEventListener('click', show);
  row.addEventListener('focusin', (event) => event.target.matches(':focus-visible') && show(event));
  const more = $('#caption-more'); // only a phone shows it. A wide screen has room for the menus
  more.onclick = () => more.setAttribute('aria-expanded', String(more.getAttribute('aria-expanded') === 'false'));
  const read = () => Object.fromEntries(PARTS.map((part) => [part, menu(part).value]));
  function set(choice) {
    for (const part of PARTS) menu(part).value = choice[part];
    mark();
  }
  // The button of a ready-made style stays pressed until a menu makes something else of it.
  function mark() {
    const now = read();
    CAPTION_PRESETS.forEach(({ choice }, i) =>
      buttons[i].setAttribute('aria-pressed', String(PARTS.every((part) => choice[part] === now[part]))),
    );
  }
  mark();
  return {
    onChange(listener) {
      tell = () => {
        explicit = true;
        listener();
      };
      toggle.addEventListener('change', tell);
      for (const part of PARTS) menu(part).addEventListener('change', () => (mark(), tell()));
    },
    // { position, size, colour, background, effect, letters }, or false when the video has no captions
    get chosen() {
      return toggle.checked && read();
    },
    follow(enabled) {
      if (!explicit) toggle.checked = enabled;
    },
    restore(choice) {
      explicit = true;
      toggle.checked = choice !== false;
      set(choice || CAPTION_PRESETS[0].choice);
    },
  };
}
