// Whose style to copy: a list of the categories and creators, with a search. The homepage has it in a window, and the
// board has it open. An item is { kind: 'category' or 'creator', id, name, about, look, category, creator }.
import * as reel from '../conductor.js';
import { face, profileFrame } from './embeds.js';
import { element, icon } from './page.js';
import { addressOf, count, thumb } from './tiles.js';

const ALL = 1000; // the front file holds far fewer

// box: the empty element for the list   choose(item) runs when somebody picks one
// real: true shows the creators as the platform does
export function startPicker({ box, choose, real = false }) {
  let known = { categories: [], creators: [] };
  let entries = []; // [{ item, shell, button }], in the order of the page. shell is what the list holds
  let options = []; // the ones in sight that can be made
  let chosen;
  let kind = 'creator'; // the half of the list that is open. A search goes through both

  const field = element('input', {
    type: 'search',
    placeholder: 'Find a category or creator',
    autocomplete: 'off',
    spellcheck: false,
  });
  field.setAttribute('aria-label', 'Find a category or creator');
  const halves = Object.entries({ creator: 'Creators', category: 'Categories' }).map(([value, name]) =>
    element('button', { value, onclick: () => open(value) }, name),
  );
  const list = element('div', { className: 'ready' });
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Categories and creators');
  const later = element('div', { className: 'later' });
  const none = element('p', { hidden: true }, 'Nothing found. Try a shorter word.');
  const scroll = element('div', { className: 'scroll' }, list, later, none);
  box.classList.add('picker');
  const switcher = element('div', { className: 'halves' }, ...halves);
  box.append(element('label', { className: 'seek' }, icon('search'), field), switcher, scroll);

  const ofCategory = (category) => ({
    kind: 'category',
    id: category.id,
    name: category.name,
    about: category.profiles === undefined ? '' : count(category.profiles, 'creator'),
    look: reel.makerOf(category),
    category,
  });
  function ofCreator(creator) {
    const category = known.categories.find(({ id }) => id === creator.category.id);
    return {
      kind: 'creator',
      id: creator.id,
      name: creator.name,
      about: creator.category.name,
      look: category ? reel.makerOf(category) : null,
      category,
      creator,
    };
  }
  // The frame of a creator already shows their picture.
  const pictureOf = ({ creator, category }) => (creator ? (real ? [] : [face(creator)]) : [thumb(category ?? {})]);
  const inside = (item) => {
    const { name, about } = item;
    const words = element('span', { className: 'who' }, element('b', { dir: 'auto' }, name));
    if (about) words.append(element('small', {}, about));
    return [...pictureOf(item), words];
  };
  // On the board there is room for the creators as the platform shows them.
  const withProfile = (item, way) =>
    real && item.creator ? element('div', { className: 'real' }, profileFrame(item.creator), way) : way;
  function option(item) {
    const button = element('button', { tabIndex: -1, onclick: () => choose(item) }, ...inside(item));
    button.setAttribute('role', 'option');
    entries.push({ item, button, shell: withProfile(item, button) });
    return entries.at(-1).shell;
  }
  // A style that can't be made here yet leads to its own page, where its files are.
  function page(item) {
    const link = element('a', { href: addressOf(item) }, ...inside(item), icon('next'));
    entries.push({ item, shell: withProfile(item, link) });
    return entries.at(-1).shell;
  }
  function group(title, items, make) {
    if (!items.length) return [];
    const made = element('div', {}, element('span', { className: 'title' }, title), ...items.map(make));
    made.setAttribute('role', 'group');
    made.setAttribute('aria-label', title);
    return [made];
  }
  function build() {
    const items = [...known.creators.map(ofCreator), ...known.categories.map(ofCategory)];
    const can = (one) => items.filter((item) => item.look && item.kind === one);
    const cannot = items.filter((item) => !item.look);
    entries = [];
    list.replaceChildren(...group('Creators', can('creator'), option), ...group('Categories', can('category'), option));
    later.replaceChildren(...group('Files only for now', cannot, page));
  }
  function draw() {
    const words = field.value.trim();
    const found = words && reel.find({ words, ...known, most: ALL });
    const ids = found && new Set([...found.creators, ...found.categories].map(({ id }) => id));
    for (const { item, shell } of entries) shell.hidden = ids ? !ids.has(item.id) : item.kind !== kind;
    for (const part of scroll.querySelectorAll('[role=group]'))
      part.hidden = ![...part.children].some((one) => !one.matches('.title') && !one.hidden);
    for (const half of halves) half.setAttribute('aria-pressed', String(!words && half.value === kind));
    none.hidden = entries.some(({ shell }) => !shell.hidden);
    options = entries.filter(({ button, shell }) => button && !shell.hidden);
    for (const { item, button } of entries) button?.setAttribute('aria-selected', String(item.id === chosen));
    for (const { button } of options) button.tabIndex = -1;
    const first = options.find(({ item }) => item.id === chosen) ?? options[0];
    if (first) first.button.tabIndex = 0; // one stop for the Tab key. The arrow keys move inside the list
    scroll.scrollTop = 0;
  }
  function open(half) {
    kind = half;
    field.value = '';
    draw();
  }
  function go(at) {
    const next = options[Math.max(0, Math.min(options.length - 1, at))];
    if (!next) return;
    for (const { button } of options) button.tabIndex = -1;
    next.button.tabIndex = 0;
    next.button.focus();
  }
  field.addEventListener('input', draw);
  field.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown') go(0);
    else if (e.key === 'Enter' && field.value.trim() && options[0]) choose(options[0].item);
    else if (e.key !== 'Enter') return;
    e.preventDefault(); // Enter must not send the form around the list
  });
  list.addEventListener('keydown', (e) => {
    const at = options.findIndex(({ button }) => button === document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (to < 0) field.focus();
    else go(to);
  });

  return {
    fill(front) {
      known = front;
      if (!front.creators.length) kind = 'category';
      build();
      draw();
    },
    mark(item) {
      chosen = item?.id;
      kind = item?.kind ?? kind;
      field.value = '';
      draw();
    },
    // Only the ones that can be made here. from: { kind, id }
    itemOf({ kind, id }) {
      const entry = known[kind === 'creator' ? 'creators' : 'categories'].find((one) => one.id === id);
      const item = entry && (kind === 'creator' ? ofCreator : ofCategory)(entry);
      return item?.look ? item : undefined;
    },
    categoryOf: (look) => known.categories.map(ofCategory).find((item) => item.look === look),
    // On a phone, the field would bring up the keyboard over the list.
    focus() {
      if (matchMedia('(pointer: coarse)').matches || !field.offsetParent)
        go(options.findIndex((o) => o.item.id === chosen));
      else field.focus();
    },
  };
}
