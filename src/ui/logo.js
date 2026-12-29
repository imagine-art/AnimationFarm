// The person's own logo: choosing it on the export step, where it stands and how large it is. It stays in this tab.
import * as reel from '../conductor.js';
import { $, element, face } from './page.js';
import { wordsFor } from './words.js';

const HINT = 'It stays in a corner of the whole video.';
const PRIVATE = ' stays on this device. A link to your reel leaves it out.';

export function startLogo() {
  const [add, remove, picker, note] = ['#logo-add', '#logo-remove', '#logo-file', '#logo-note'].map((id) => $(id));
  const [position, size] = [$('#logo-position'), $('#logo-size')];
  let tell;
  let file; // the logo that was opened: { image, light, title }
  let chosen; // the same one with its place and size. It is a new object after every change
  let turn = 0;

  function use(next) {
    file = next;
    chosen = file && { ...file, position: position.value, size: size.value };
    for (const part of [remove, $('#logo-menus'), $('#logo-picture')]) part.hidden = !file;
    face(add, file ? 'Change logo' : 'Add your logo');
    note.replaceChildren(...(file ? [element('bdi', {}, file.title), PRIVATE] : [HINT]));
    if (file) preview(file.image);
    tell?.();
  }
  function preview(image) {
    const canvas = $('#logo-picture');
    canvas.width = canvas.height = 132;
    const scale = Math.min(132 / image.width, 132 / image.height);
    const [width, height] = [image.width * scale, image.height * scale];
    canvas.getContext('2d').drawImage(image, (132 - width) / 2, (132 - height) / 2, width, height);
  }

  add.addEventListener('click', () => picker.click());
  picker.addEventListener('change', async () => {
    const [picked] = picker.files;
    picker.value = ''; // so that the same file can be chosen again
    if (!picked) return;
    const mine = ++turn;
    note.textContent = 'Opening your logo';
    try {
      const opened = await reel.openLogo(picked);
      if (mine === turn) use(opened);
    } catch (error) {
      if (mine === turn) note.textContent = wordsFor(error, 'PICTURE_UNREADABLE'); // the logo from before stays
    }
  });
  remove.addEventListener('click', () => {
    turn++; // a file that is still being opened must not come back
    use();
    add.focus(); // the button that had the focus is gone
  });
  for (const menu of [position, size]) menu.addEventListener('change', () => use(file));
  use();

  return {
    onChange(listener) {
      tell = listener;
    },
    // { image, light, title, position, size }, or undefined. Somebody else's reel plays without it.
    get chosen() {
      return document.body.classList.contains('guest') ? undefined : chosen;
    },
  };
}
