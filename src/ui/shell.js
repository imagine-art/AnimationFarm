// What every page of the directory has: the places at the side, the search at the top and the way back.
import * as reel from '../conductor.js';
import { $, element } from './page.js';
import { startSearch } from './search.js';
import { startTheme } from './theme.js';
import { addressOf, thumb } from './tiles.js';

const AT_THE_SIDE = 6;
const PROBLEM = {
  NOT_FOUND: ["This page isn't here", 'The link may be old or incomplete.'],
  OFFLINE: ["This page didn't load", 'Check your connection, then try again.'],
};

// What public/frame.js needs to draw the frame of the next page before anything else is there.
const FRAME = 'cfp-frame';
function remember(news) {
  try {
    localStorage.setItem(FRAME, JSON.stringify({ ...JSON.parse(localStorage.getItem(FRAME)), ...news }));
  } catch {
    // Storage is off, so the next frame fills in a moment later.
  }
}
export function countSaved() {
  const saved = reel.saved().length || '';
  $('#saved-count').textContent = saved;
  remember({ saved });
  document.dispatchEvent(new Event('savedchange'));
}
export function showProblem(error) {
  console.error(error);
  const code = PROBLEM[error.code] ? error.code : 'OFFLINE';
  const [title, text] = PROBLEM[code];
  $('#problem-title').textContent = title;
  $('#problem-text').textContent = text;
  $('#retry').hidden = code === 'NOT_FOUND';
  $('#first').hidden = code !== 'NOT_FOUND';
  $('#retry').addEventListener('click', () => location.reload());
  $('#problem').hidden = false;
  document.body.dataset.state = 'problem';
}
export function showPage() {
  $('#page').hidden = false;
  document.body.dataset.state = 'open';
}

// Somebody who chooses a place at the side has it open under the pointer. It stays open on the next page until the
// pointer moves, and then the pointer decides.
function keepSide() {
  const side = $('#side');
  side.addEventListener('click', (e) => {
    const elsewhere = e.metaKey || e.ctrlKey || e.shiftKey || e.target.closest('a')?.target;
    if (elsewhere || !e.target.closest('a') || !matchMedia('(hover: hover)').matches) return;
    if (!side.matches(':hover, :has(:focus-visible)')) return;
    try {
      sessionStorage.setItem('cfp-side', 'open');
    } catch {
      // Storage is off, so it starts closed.
    }
  });
  const letGo = () => delete document.documentElement.dataset.side;
  for (const kind of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'blur', 'pageshow'])
    addEventListener(kind, (e) => (kind !== 'pageshow' || e.persisted) && letGo(), { passive: true });
}

// public/frame.js has drawn the shelf from memory. It is drawn again only when it has changed.
function fillShelf(categories, open) {
  const shelf = categories.map(({ id, name, art = [] }) => ({ id, name, picture: art[0]?.small }));
  const there = [...document.querySelectorAll('#side-categories a')].map((link) => [
    new URL(link.href).searchParams.get('id'),
    link.textContent,
    $('img', link)?.getAttribute('src'),
  ]);
  remember({ shelf });
  if (JSON.stringify(there) === JSON.stringify(shelf.map(({ id, name, picture }) => [id, name, picture]))) return;
  $('#side-categories').replaceChildren(
    ...categories.map((category) => {
      const href = addressOf({ kind: 'category', id: category.id });
      const link = element('a', { href }, thumb(category), element('span', {}, category.name));
      if (category.id === open) link.setAttribute('aria-current', 'page');
      return element('li', {}, link);
    }),
  );
}

// Answers with the front file as a promise, because every page can already show something without it.
// id: the category or creator that is open   back: does the page have the way back   words: what the search has in it
export function startShell({ id, back = Boolean(id), words = '' } = {}) {
  startTheme();
  keepSide();
  countSaved();
  addEventListener('storage', (event) => {
    if (event.key === 'pedia.saved' || event.key === null) countSaved();
  });
  addEventListener('pageshow', countSaved);
  // The browser knows whether the page before this one was ours. Somebody who came from elsewhere goes to the homepage.
  $('#back').hidden = !back;
  $('#back').addEventListener('click', () => (window.navigation?.canGoBack ? history.back() : location.assign('./')));

  const front = reel.openFront();
  startSearch({ front, words });
  front.then(
    ({ categories }) => fillShelf(categories.slice(0, AT_THE_SIDE), id),
    () => ($('#shelf').hidden = true), // the page itself says what went wrong
  );
  return front;
}
