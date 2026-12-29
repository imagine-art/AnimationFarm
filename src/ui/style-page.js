// What the page of a category and the page of a creator share: the way to the board, the details at the side
// and the files to take away.
import * as reel from '../conductor.js';
import { $, copy, element } from './page.js';
import { countSaved } from './shell.js';
import { startGuides } from './style-files.js';
import { boardOf, saveFace } from './tiles.js';

const VOICE = { none: 'None', narration: 'One narrator', dialogue: 'Characters talk' };

export const plain = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'style';
const size = (bytes) => (bytes < 1e6 ? `${Math.ceil(bytes / 1000)} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

const factsOf = ({ recipe, story, look }) => [
  ['Length', `${story.seconds.min} to ${story.seconds.max} seconds`],
  ['Voice', VOICE[recipe.voice]],
  ['Captions', recipe.captions ? 'Yes' : 'No'],
  ['Music', recipe.music ? 'Yes' : 'No'],
  ['Font', look.font.family],
];

// gist: the line with the number that matters, as text and elements
// item: what Save keeps, { kind, id, name, colours }
export function showStyle({ name, about, gist, item, style, files, inside, zip }) {
  document.title = `${name} · AnimationFarm`;
  $('#name').textContent = name;
  $('#about').textContent = about;
  $('#gist').append(...gist);
  $('#info').append(
    ...factsOf(style).map(([term, value]) => element('div', {}, element('dt', {}, term), element('dd', {}, value))),
  );
  Object.assign($('#everything'), { href: zip.url, download: `${plain(name)}.zip` });
  $('#everything').title = `ZIP, ${size(zip.bytes)}`;
  showColours(style.look.colours);
  startGuides({ files, inside, zip, name: plain(name) });

  const refreshSave = () => saveFace($('#save'), reel.isSaved(item));
  refreshSave();
  document.addEventListener('savedchange', refreshSave);
  $('#save').addEventListener('click', () => {
    const now = reel.toggle(item);
    countSaved();
    $('#heard').textContent = now ? 'Saved' : 'Removed from Saved';
  });
  reel.opened(item);
}

// Videos are made on the board. This page only leads there, with this category or creator already chosen.
export function startCreate({ style, item }) {
  if (reel.makerOf(style.recipe)) $('#create').href = boardOf(item);
  else onlyFiles();
}

// A style that the video maker can't draw yet. Its files help someone who makes it another way.
function onlyFiles() {
  $('#create').remove();
  $('#everything').className = 'big';
  $('.lead .pair').before($('#everything'));
  $('#copy-with').hidden = false;
}

// ---------- the colours ----------
function showColours(colours) {
  const line = $('#copied');
  const unique = colours.filter(({ value }, i) => colours.findIndex((other) => other.value === value) === i);
  let timer;
  $('#colours').append(
    ...unique.map(({ role, value }) => {
      const name = `${role[0].toUpperCase()}${role.slice(1)} ${value}`;
      const button = element('button', { title: `Copy ${name}` });
      button.setAttribute('aria-label', `Copy ${name}`);
      button.style.background = value;
      button.addEventListener('click', async () => {
        line.textContent = (await copy(value)) ? `Copied ${value}` : `Couldn't copy. The colour is ${value}`;
        clearTimeout(timer);
        timer = setTimeout(() => (line.textContent = ''), 4000);
      });
      return button;
    }),
  );
}
