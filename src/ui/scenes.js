import { editScene } from './scene-order.js';
// The list beside the reel: each line with its pictures, and the search that swaps them.
import * as reel from '../conductor.js';
import { $, element, icon, screen } from './page.js';
import { navigateButtons } from './steps.js';
import { wordsFor } from './words.js';

const plain = (name) => reel.ownPicture(name)?.title ?? name.replaceAll('-', ' ');

const THUMB = 68; // pixels, twice the size on the page
function thumb(name) {
  const image = reel.ownPicture(name)?.image;
  if (!image) return icon(name);
  const small = element('canvas', { width: THUMB, height: THUMB });
  small.setAttribute('aria-hidden', 'true');
  const k = THUMB / Math.max(image.width, image.height);
  const [w, h] = [image.width * k, image.height * k];
  const pen = small.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, (THUMB - w) / 2, (THUMB - h) / 2, w, h);
  return small;
}

const KEPT = 'A photo or a logo. It stays on this device, so a link to your reel shows one of our pictures instead.';

// propsOf answers the pictures that a scene has right now. The rows are drawn again only after new art has loaded.
export function startScenes({ onJump, onPicture, edit, propsOf }) {
  const list = $('#scenes');
  let shown = -1;
  let history;

  function onEdit(index, action) {
    const state = edit();
    if (state.busy || screen() !== 'done') return;
    if (state.reading) return state.say('Wait for the narration to finish before editing scenes.');
    return editScene({
      ...state,
      index,
      action,
      makeBoard: reel.makeBoard,
      focus: (i) => list.children[i]?.querySelector('.line')?.focus(),
    });
  }

  function fill({ board, pictures, focus }) {
    if (!focus) history = board.scenes.map(() => ({ undo: [], redo: [] }));
    const restore = focus && list.contains(document.activeElement);
    shown = -1;
    list.replaceChildren(
      ...board.scenes.map((scene, i) => {
        const line = element('button', { className: 'line', dir: 'auto', onclick: () => onJump(i) }, scene.line);
        const item = element('li', {}, line);
        if (!pictures) return item;
        const row = element('div', { className: 'pics' });
        scene.props.forEach((p, slot) => {
          const change = element('button', { className: 'pic' }, thumb(p.icon), 'Change');
          change.setAttribute('aria-label', `Change the ${plain(p.icon)} picture`);
          change.addEventListener('click', () => search(item, i, slot));
          row.append(change);
        });
        if (scene.props.length < 2) {
          const add = element('button', { className: 'pic' }, icon('plus'), 'Add a picture');
          add.addEventListener('click', () => search(item, i, scene.props.length));
          row.append(add);
        }
        const { undo, redo } = history[i];
        function action(name, from, to) {
          if (!from.length) return;
          const button = element('button', { className: 'link' }, name);
          button.setAttribute('aria-label', `${name} picture change in scene ${i + 1}`);
          button.onclick = () => {
            if (!from.length) return;
            const { slot, restore } = from.pop();
            to.push({ slot, restore: propsOf(i) });
            onPicture(i, { slot, restore });
          };
          row.append(button);
        }
        action('Undo', undo, redo);
        action('Redo', redo, undo);
        item.append(row);
        const actions = element('div', { className: 'pics' });
        for (const [label, disabled] of [
          ['Move up', i === 0],
          ['Move down', i === board.scenes.length - 1],
          ['Duplicate', false],
          ['Delete', board.scenes.length === 1],
        ]) {
          const button = element('button', { className: 'link', disabled, onclick: () => onEdit(i, label) }, label);
          button.setAttribute('aria-label', label + ' scene ' + (i + 1));
          actions.append(button);
        }
        item.append(actions);
        return item;
      }),
    );
    if (restore) list.children[focus[0]]?.querySelectorAll('.pic')[focus[1]]?.focus();
  }

  function search(item, scene, slot) {
    $('.find')?.remove();
    const field = element('input', { type: 'search', placeholder: 'Search pictures, like rocket or dog' });
    field.setAttribute('aria-label', 'Search pictures');
    const hits = element('div', { className: 'hits' });
    function use(name) {
      const props = propsOf(scene);
      if (props[slot]?.icon !== name) {
        const { undo, redo } = history[scene];
        undo.push({ slot, restore: props });
        if (undo.length > 20) undo.shift();
        redo.length = 0;
      }
      onPicture(scene, { slot, icon: name });
    }
    const look = () => {
      const names = reel.searchPictures({ text: field.value });
      hits.replaceChildren(
        ...names.map((name) => {
          const hit = element('button', { title: plain(name), onclick: () => use(name) }, thumb(name));
          hit.setAttribute('aria-label', plain(name));
          return hit;
        }),
      );
      if (!names.length) hits.textContent = 'No picture for that word. Try a simpler one.';
    };
    field.addEventListener('input', look);
    const find = element('div', { className: 'find' }, field, hits, ownPicker({ use, look }));
    find.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      find.remove();
      item.querySelectorAll('.pic')[slot].focus();
    });
    item.append(find);
    look();
    field.focus();
  }

  // A button that opens a picture from the device, with a line that says where it stays and what went wrong.
  function ownPicker({ use, look }) {
    const picker = element('input', { type: 'file', accept: 'image/*', hidden: true });
    picker.setAttribute('aria-label', 'Choose your picture');
    const button = element('button', { className: 'mid quiet', onclick: () => picker.click() }, 'Use your own picture');
    const note = element('p', {}, KEPT);
    note.setAttribute('role', 'status');
    const part = element('div', { className: 'own-picture' }, button, picker, note);
    let turn = 0;
    picker.addEventListener('change', async () => {
      const [file] = picker.files;
      picker.value = ''; // so that the same file can be chosen again
      if (!file) return;
      const mine = ++turn;
      note.textContent = 'Opening your picture';
      try {
        const name = await reel.addOwnPicture(file);
        if (mine !== turn || !part.isConnected) return;
        note.textContent = KEPT;
        // Nothing in the reel may change while it is being saved or made again. The picture is then the first one here.
        if (screen() === 'done' && !list.inert) use(name);
        else look();
      } catch (error) {
        if (mine === turn) note.textContent = wordsFor(error, 'PICTURE_UNREADABLE');
      }
    });
    return part;
  }

  return {
    fill,
    // Keep a picture search open while speech changes the timings of the scene buttons.
    retime(count) {
      const focused = list.contains(document.activeElement);
      while (list.children.length > count) list.lastElementChild.remove();
      if (focused && !list.contains(document.activeElement)) list.lastElementChild?.querySelector('.line').focus();
    },
    // Marks the line that is being spoken.
    mark(i) {
      if (i === shown) return;
      list.children[shown]?.classList.remove('on');
      list.children[i]?.classList.add('on');
      shown = i;
    },
  };
}

export function startLooks(LOOKS, change) {
  const swap = new Map(
    LOOKS.map(({ id, name }) => {
      const button = element('button', { onclick: () => change(id) }, name);
      $('#swap').append(button);
      return [id, button];
    }),
  );
  navigateButtons($('#swap'), [...swap.values()]);
  return (id) => {
    for (const [name, button] of swap) button.setAttribute('aria-pressed', String(name === id));
  };
}
