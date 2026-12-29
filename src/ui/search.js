// The search at the top of every page. Results open under it while you type. The arrow keys move through them.
import * as reel from '../conductor.js';
import { face } from './embeds.js';
import { $, element, icon } from './page.js';
import { addressOf, count, thumb } from './tiles.js';

const MOST = 5; // of each kind

const allOf = (words) => `./browse.html?show=results&find=${encodeURIComponent(words)}`;

export function startSearch({ front, words: before }) {
  const field = $('#find');
  const panel = $('#found');
  let known = { categories: [], creators: [] };
  let options = [];
  let at = -1;
  field.value = before;

  front.then(
    (loaded) => {
      known = loaded;
      if (document.activeElement === field) show();
    },
    () => {},
  );

  function option({ href, name, about, picture, className = '' }) {
    const text = element('span', { className: 'who' }, element('b', { dir: 'auto' }, name));
    if (about) text.append(element('small', {}, about));
    const link = element('a', { id: `found-${options.length}`, className, href, tabIndex: -1 }, picture, text);
    link.setAttribute('role', 'option');
    link.setAttribute('aria-selected', 'false');
    link.addEventListener('pointermove', () => choose(options.indexOf(link)));
    options.push(link);
    return link;
  }
  function group(title, items) {
    if (!items.length) return [];
    const made = element('div', {}, element('span', { className: 'title' }, title), ...items.map(option));
    made.setAttribute('role', 'group');
    made.setAttribute('aria-label', title);
    return [made];
  }
  const ofCategory = (category) => ({
    href: addressOf({ kind: 'category', id: category.id }),
    name: category.name,
    about: count(category.profiles, 'creator'),
    picture: thumb(category),
  });
  const ofCreator = (creator) => ({
    href: addressOf({ kind: 'creator', id: creator.id }),
    name: creator.name,
    about: `@${creator.handle} \u00b7 ${creator.category.name}`,
    picture: face(creator),
  });
  const every = (words) => ({
    href: allOf(words),
    name: `See all results for \u201c${words}\u201d`,
    picture: element('span', { className: 'sign' }, icon('search')),
    className: 'every',
  });

  function show() {
    const words = field.value.trim();
    options = [];
    at = -1;
    const parts = words ? results(words) : start();
    panel.replaceChildren(...parts);
    panel.hidden = !parts.length;
    field.setAttribute('aria-expanded', String(!panel.hidden));
    field.removeAttribute('aria-activedescendant');
    if (words) $('#heard').textContent = options.length ? count(options.length - 1, 'result') : 'Nothing found';
  }
  function results(words) {
    const { categories, creators } = reel.find({ words, ...known, most: MOST });
    if (!categories.length && !creators.length)
      return [element('p', {}, `Nothing found for \u201c${words}\u201d. Try a shorter word.`)];
    return [
      ...group('Categories', categories.map(ofCategory)),
      ...group('Creators', creators.map(ofCreator)),
      option(every(words)),
    ];
  }
  function start() {
    const recent = reel.recent(); // the latest first
    const ids = new Set(recent.map((item) => item.id));
    const again = recent.flatMap(({ id }) => [
      ...known.categories.filter((category) => category.id === id).map(ofCategory),
      ...known.creators.filter((creator) => creator.id === id).map(ofCreator),
    ]);
    return [
      ...group('Recently opened', again.slice(0, 4)),
      ...group(
        'Top categories',
        known.categories
          .filter(({ id }) => !ids.has(id))
          .slice(0, 4)
          .map(ofCategory),
      ),
    ];
  }
  function choose(next) {
    options[at]?.setAttribute('aria-selected', 'false');
    at = next;
    options[at]?.setAttribute('aria-selected', 'true');
    if (options[at]) field.setAttribute('aria-activedescendant', options[at].id);
  }
  function close() {
    panel.hidden = true;
    field.setAttribute('aria-expanded', 'false');
    field.removeAttribute('aria-activedescendant');
  }

  field.addEventListener('input', show);
  field.addEventListener('focus', show);
  field.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && options.length) {
      e.preventDefault();
      if (panel.hidden) show();
      choose(at < 0 ? (step > 0 ? 0 : options.length - 1) : (at + step + options.length) % options.length);
      options[at].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const words = field.value.trim();
      if (options[at] && !panel.hidden) options[at].click();
      else if (words) location.assign(allOf(words));
    } else if (e.key === 'Escape') {
      if (field.value) field.value = '';
      close();
      field.blur();
    }
  });
  addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || $('dialog[open]');
    const hot = (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing);
    if (!hot || $('dialog[open]')) return;
    e.preventDefault();
    field.focus();
    field.select();
  });
  addEventListener('pointerdown', (e) => !$('#finder').contains(e.target) && close());
  $('#finder').addEventListener(
    'focusout',
    (e) => e.relatedTarget && !$('#finder').contains(e.relatedTarget) && close(),
  );
}
