// The part of the board that says whose style the video copies. Nothing else shows before somebody has chosen a category
// or a creator. The address of the page always names the choice, so loading it again or sending it on keeps it.
import * as reel from '../conductor.js';
import { LOOKS } from './box.js';
import { face, profileFrame, profileUrl } from './embeds.js';
import { $, PAGES, element, icon } from './page.js';
import { startPicker } from './picker.js';
import { platformName, thumb } from './tiles.js';

const KINDS = ['creator', 'category'];
const ID = /^[a-z]{2}_[a-z2-7]{26}$/;
// Without the directory, the styles that this app draws are still there.
const alone = { categories: LOOKS.map(({ id, name }) => ({ id, name, renderer: id })), creators: [] };
const PLAIN = { voice: 'narration', captions: true, music: true };
const plainStyle = (look) => ({ recipe: { ...PLAIN, pictures: ['drawn'], renderer: { id: look } } });

// onStyle(promise) hears the style of every new choice
export function startSource({ box, front, onStyle }) {
  const [board, card, list] = ['#board', '#chosen', '#picker'].map((name) => $(name));
  const query = new URLSearchParams(location.search);
  const asked = KINDS.map((kind) => ({ kind, id: query.get(kind) })).find(({ id }) => id);
  let known = alone;
  let loaded = false;
  let changing = false;
  let shown; // the item on the card

  const picker = startPicker({
    box: list,
    real: true,
    choose(item) {
      changing = false;
      box.pick(item.look, item);
      show();
      $('#script').focus({ preventScroll: true }); // the next question
    },
  });
  const itemNow = () => (box.from && picker.itemOf(box.from)) ?? (box.look ? picker.categoryOf(box.look) : undefined);

  function show() {
    if (!loaded) return;
    const item = itemNow();
    board.dataset.asks = !item || changing ? 'who' : 'what';
    $('#board-title').textContent = !item || changing ? 'Whose style do you want to copy?' : titleOf(item);
    if (item?.id === shown?.id) return;
    shown = item;
    picker.mark(item);
    if (!item) return;
    card.replaceChildren(...faceOf(item));
    const style = ID.test(item.id) ? reel.styleOf(item) : Promise.resolve(plainStyle(item.look));
    onStyle(
      style.catch((error) => {
        console.error(error);
        return item.look === 'film' ? { recipe: { ...PLAIN, pictures: ['generated'] } } : plainStyle(item.look);
      }),
    );
  }
  const titleOf = ({ kind, name }) => (kind === 'creator' ? `Copy ${name}’s style` : `Copy the ${name} style`);

  // Whoever is copied, as the platform shows them. A category shows the creator in it whom people like most.
  function faceOf(item) {
    const creator = item.creator ?? known.creators.find(({ category }) => category.id === item.id);
    const words = element('span', { className: 'who' }, element('b', { dir: 'auto' }, item.name));
    if (item.about) words.append(element('small', {}, item.about));
    const change = element('button', { id: 'change', className: 'mid quiet', onclick: startChange }, 'Change');
    const row = element(
      'div',
      { className: 'row' },
      item.creator ? face(creator) : thumb(item.category),
      words,
      change,
    );
    if (!creator) return item.category.art?.length ? [row, thumb(item.category, 'large')] : [row];
    const way = element(
      'a',
      { className: 'profile-link', href: profileUrl(creator), target: '_blank', rel: 'noopener' },
      `See ${creator.name} on ${platformName(creator.platform)}`,
      icon('out'),
      element('span', { className: 'offscreen' }, '(opens a new tab)'),
    );
    way.classList.toggle('of-category', !item.creator);
    return [row, profileFrame(creator), way];
  }
  function startChange() {
    changing = true;
    show();
    picker.focus();
  }
  // Escape goes back to the one that was chosen.
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !changing) return;
    changing = false;
    show();
    $('#change').focus();
  });
  // A link to a reel stays as it came until somebody makes their own.
  function keepAddress() {
    if (!loaded || !shown || location.hash || !ID.test(shown.id)) return;
    // Keep the privacy choice on reload, including after the desktop handoff clears the script from the address.
    const local = !PAGES && $('#where input:checked')?.value === 'local';
    const address = `${location.pathname}?${shown.kind}=${shown.id}${local ? '&mode=local' : ''}`;
    if (address !== location.pathname + location.search) history.replaceState(null, '', address);
  }
  function refresh() {
    show();
    keepAddress();
  }
  $('#where').addEventListener('change', keepAddress);
  document.addEventListener('stylechosen', refresh);
  document.addEventListener('reelscreen', refresh);

  return {
    // Fills the list, and then takes the choice from the address. That one counts more than an older draft, but not more
    // than the look of a reel that somebody shared.
    async begin() {
      const found = await Promise.resolve(front).catch(() => {});
      if (found?.categories.some(reel.makerOf)) {
        const woodcut = alone.categories.find(({ id }) => id === 'woodcut');
        known = found.categories.some((category) => reel.makerOf(category) === 'woodcut')
          ? found
          : { ...found, categories: [...found.categories, woodcut] };
      }
      picker.fill(known);
      loaded = true;
      const item = asked && picker.itemOf(asked);
      const shared = location.hash && box.look;
      if (item && (!shared || shared === item.look)) box.pick(item.look, item);
      else refresh();
    },
    get shown() {
      return shown;
    },
  };
}
