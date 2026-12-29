// A card of a creator or a video opens here, over the page that somebody is on: the real profile or video on one side,
// and on the other what to do with it. Their page on the platform is one more button, and never a surprise.
import * as reel from '../conductor.js';
import { profileFrame, profileUrl, videoFrame } from './embeds.js';
import { $, element, icon, openDialog } from './page.js';
import { countSaved } from './shell.js';
import { addressOf, behind, boardOf, isSafe, MANY, platformName, saveFace, short } from './tiles.js';

const VIDEOS = 4;

const outside = (text, href) =>
  element(
    'a',
    { className: 'mid quiet', href, target: '_blank', rel: 'noopener' },
    text,
    icon('out'),
    element('span', { className: 'offscreen' }, '(opens a new tab)'),
  );

// front: a promise of the front file, which knows the category of every creator on it
export function startWindows(front) {
  const stage = element('div', { className: 'shown' });
  const side = element('div', { className: 'side' });
  const close = element('button', { className: 'close' }, 'Close');
  const dialog = element('dialog', { id: 'window' }, close, stage, side);
  dialog.setAttribute('aria-labelledby', 'window-title');
  document.body.append(dialog);
  let turn = 0; // of the card that is open now
  let refreshSave;
  document.addEventListener('savedchange', () => refreshSave?.());

  document.addEventListener('click', (e) => {
    const link = e.target.closest('a');
    const card = behind.get(link);
    if (!card || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab gets the whole page
    e.preventDefault();
    open(card);
  });
  dialog.addEventListener('close', () => stage.replaceChildren()); // a video that plays stops

  async function open({ creator, video }) {
    const mine = ++turn;
    show(video ? videoFrame({ video, by: creator }) : profileFrame(creator));
    const { categories = [], creators = [] } = (await front.catch(() => {})) ?? {};
    if (mine !== turn) return;
    const known = { ...creators.find(({ id }) => id === creator.id), ...creator };
    const category = categories.find(({ id }) => id === known.category?.id);
    side.replaceChildren(...about({ creator: known, category, video }));
    if (!dialog.open) openDialog(dialog);
    const list = await videosOf(known);
    if (mine === turn && list.length) side.append(...list);
  }
  function show(frame) {
    stage.replaceChildren(frame);
  }

  function about({ creator, category, video }) {
    const { id, name, handle, platform, likes, colours } = creator;
    const facts = [
      handle !== name && `@${handle}`,
      category?.name,
      !video && likes >= MANY && `${short(likes)} likes on one video`,
      video?.likes >= MANY && `${short(video.likes)} likes`,
    ];
    const item = { kind: 'creator', id, name, colours };
    const create = element('a', { className: 'big', href: boardOf(item) }, 'Create a video like this');
    const files = element('a', { className: 'mid quiet', href: addressOf(item) }, 'Everything to make it');
    const save = element('button', { className: 'mid quiet' });
    refreshSave = () => saveFace(save, reel.isSaved(item));
    refreshSave();
    save.addEventListener('click', () => {
      reel.toggle(item);
      countSaved();
    });
    if (category && !reel.makerOf(category)) {
      create.hidden = true;
      files.className = 'big'; // its files are all there is for now
    }
    return [
      element('h2', { id: 'window-title', dir: 'auto' }, video?.title ?? name),
      element('p', { className: 'facts', dir: 'auto' }, [video && name, ...facts].filter(Boolean).join(' · ')),
      ...(category?.about ? [element('p', { className: 'tells' }, category.about)] : []),
      create,
      files,
      element(
        'div',
        { className: 'pair' },
        save,
        outside(video ? `Watch on ${platformName(platform)}` : 'See profile', video?.url ?? profileUrl(creator)),
      ),
    ];
  }

  // Their best videos. A press plays one beside the list.
  async function videosOf(creator) {
    const found = await reel.openCreator(creator.id).catch(() => {});
    const some = (found?.videos ?? []).filter((video) => isSafe({ video })).slice(0, VIDEOS);
    if (!some.length) return [];
    const buttons = some.map((video) => {
      const words = element('span', { className: 'who' }, element('b', { dir: 'auto' }, video.title));
      if (video.likes >= MANY) words.append(element('small', {}, `${short(video.likes)} likes`));
      const button = element('button', {}, icon('play'), words);
      button.addEventListener('click', () => {
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
        show(videoFrame({ video, by: creator }));
        if (innerWidth <= 760) stage.scrollIntoView({ block: 'start' });
      });
      button.setAttribute('aria-pressed', 'false');
      return button;
    });
    return [element('h3', {}, 'Best videos'), element('div', { className: 'plays' }, ...buttons)];
  }
  return { open, close: () => $('.close', dialog).click() };
}
