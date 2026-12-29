// The lists. ?show=creators and ?show=saved choose another one than the categories, and ?show=results&find= has
// everything that fits some words.
import * as reel from '../conductor.js';
import { startCreatorList } from './creator-list.js';
import { $ } from './page.js';
import { startRail } from './rail.js';
import { showPage, showProblem, startShell } from './shell.js';
import { count, cover, creatorCard } from './tiles.js';
import { startWindows } from './window.js';

const LISTS = { categories: showCategories, creators: showCreators, saved: showSaved, results: showResults };
const MOST = 60; // results of each kind

export async function startBrowse(query) {
  const place = Object.hasOwn(LISTS, query.show ?? '') ? query.show : 'categories';
  let front;
  try {
    front = await startShell({ back: place === 'results', words: place === 'results' ? query.find : '' });
  } catch (error) {
    return showProblem(error);
  }
  LISTS[place](front, query);
  startWindows(Promise.resolve(front));
  document.title = `${$('#title').textContent} · AnimationFarm`;
  showPage();
  if (place === 'creators') startRail($('#sieve'));
}

function head(title, sub) {
  $('#title').textContent = title;
  $('#sub').textContent = sub;
}
// Two lists on one page have headings. One list has the title of the page.
function fill({ categories = [], creators = [], headings = true }) {
  $('#categories').replaceChildren(...categories.map(cover));
  $('#people').replaceChildren(...creators.map(creatorCard));
  for (const [list, items] of [
    ['#categories', categories],
    ['#people', creators],
  ]) {
    const part = $(list).closest('section');
    part.hidden = !items.length;
    $('h2', part).hidden = !headings;
  }
}
function nothing({ title, text, action, href, onclick }) {
  $('#none h2').textContent = title;
  $('#none p').textContent = text;
  $('#none a').hidden = !href;
  $('#none button').hidden = !onclick;
  const way = $(href ? '#none a' : '#none button');
  way.textContent = action;
  if (href) way.href = href;
  else way.onclick = onclick;
}

function showCategories({ categories }) {
  head('Categories', 'Pick a style and copy it.');
  fill({ categories, headings: false });
}

function showCreators({ creators }, query) {
  head('Creators', '');
  $('#people').closest('section').hidden = false;
  $('#people-title').hidden = true;
  const list = startCreatorList({ creators, query, onEmpty: (empty) => ($('#none').hidden = !empty) });
  nothing({
    title: 'No creators found',
    text: 'Try a shorter name, or another category.',
    action: 'Show all creators',
    onclick: () => list.clear(),
  });
}

function showSaved({ categories, creators }) {
  const of = (kind, items) => {
    const byId = new Map(items.map((item) => [item.id, item]));
    return (saved) => saved.filter((item) => item.kind === kind).map((item) => byId.get(item.id) ?? item);
  };
  const styles = of('category', categories);
  const people = of('creator', creators);
  function update() {
    const saved = reel.saved();
    fill({ categories: styles(saved), creators: people(saved) });
    $('#none').hidden = saved.length > 0;
  }
  head('Saved', 'Kept in this browser. Nobody else can see it.');
  update();
  document.addEventListener('savedchange', update);
  nothing({
    title: 'Nothing saved yet',
    text: 'Press Save on a category or a creator to keep it here.',
    action: 'Explore categories',
    href: './browse.html',
  });
}

function showResults({ categories, creators }, { find: typed = '' }) {
  const words = typed.trim();
  const found = reel.find({ words, categories, creators, most: MOST });
  const parts = [
    found.categories.length &&
      `${found.categories.length} ${found.categories.length === 1 ? 'category' : 'categories'}`,
    found.creators.length && count(found.creators.length, 'creator'),
  ].filter(Boolean);
  const title = words ? `Results for \u201c${words}\u201d` : 'Search';
  if (parts.length) {
    head(title, parts.join(' and '));
    return fill(found);
  }
  head(title, words ? 'Nothing found. Try a shorter word, or start from a category.' : 'Type a name or a style above.');
  fill({ categories });
}
