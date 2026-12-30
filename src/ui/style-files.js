// The files of a pack, like the side of a code editor: the guides first, then the folders. Text and pictures open on the
// page. The rest are downloads, also kinds that are newer than this page.
import { openGuide, openInside } from '../conductor.js';
import { $, copy, element, still } from './page.js';
import { startTree } from './tree.js';

const ABOUT = {
  readme: 'Start here. What is in the folder, and how to make the first video.',
  recipe: 'How this style is made, step by step.',
  prompts: 'Prompts that are ready to use.',
  skill: 'Give this file to an AI assistant, and it writes and makes videos in this style.',
  design: 'Where things go in the frame, and how big the words are.',
  look: 'Colours, light, texture and motion.',
  videos: 'The videos to match, by the creators themselves.',
  accounts: 'The creators in this style.',
  style: 'Every value in one file, for programs.',
  kit: 'Where everything in the folder comes from.',
};
const FIRST = Object.keys(ABOUT);
const TEXT =
  /(\.(md|txt|js|mjs|cjs|jsx|ts|tsx|py|json|html|css|glsl|frag|vert|sh|ps1|ya?ml|toml|svg|srt|csv|cfg|ini)|LICENSE|NOTICE)$/i;
const PICTURE = /\.(png|jpe?g|webp|gif)$/i;
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

export function startGuides({ files, inside, zip, name }) {
  const guides = files
    .filter((file) => /\.(md|json)$/.test(file.path))
    .sort((a, b) => (FIRST.indexOf(a.kind) + 1 || 99) - (FIRST.indexOf(b.kind) + 1 || 99));
  const others = files.filter((file) => !guides.includes(file) && !['art', 'film', 'small'].includes(file.kind));
  const panel = $('#guide');
  const text = $('#text');
  const picture = $('#picture');
  const copyButton = $('#copy');
  let open;
  let selection = 0;

  const tabs = guides.map((file, i) => {
    const tab = element('button', { id: `tab-${i}`, onclick: () => show(file) }, file.path);
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'guide');
    return tab;
  });
  $('#tabs').append(...tabs);
  const tree = startTree({ box: $('#folders'), files: inside, onOpen: show });

  // Puts the highlight behind the open file. The first time and after a resize it jumps, and otherwise it slides.
  function point() {
    const tab = tabs[guides.indexOf(open)];
    $('#tabs').classList.toggle('none', !tab); // a file in a folder has a highlight of its own
    if (!tab) return;
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = tab;
    for (const [name, value] of Object.entries({ x, y, w, h })) $('#tabs').style.setProperty(`--${name}`, `${value}px`);
  }
  new ResizeObserver(() => {
    $('#tabs').classList.remove('moves');
    point();
    requestAnimationFrame(() => $('#tabs').classList.add('moves'));
  }).observe($('#tabs'));

  // A guide has an address of its own. A file in a folder comes out of the ZIP, and gets an address here.
  async function load(file) {
    if (guides.includes(file)) file.text ??= await openGuide({ url: file.url });
    if (file.url) return;
    const data = await openInside({ zip: zip.url, path: file.path });
    const type = TYPES[file.path.split('.').pop().toLowerCase()];
    file.url = URL.createObjectURL(new Blob([data], type && { type }));
    if (TEXT.test(file.path)) file.text = new TextDecoder().decode(data);
  }
  async function show(file) {
    const current = ++selection;
    open = file;
    const index = guides.indexOf(file);
    tabs.forEach((tab, n) => {
      tab.setAttribute('aria-selected', String(n === index));
      tab.tabIndex = n === Math.max(index, 0) ? 0 : -1;
    });
    tree.mark(file);
    point();
    panel.setAttribute('aria-label', file.path);
    $('#guide-about').textContent = ABOUT[file.kind] ?? file.path;
    copyButton.textContent = 'Copy';
    copyButton.hidden = true;
    picture.hidden = true;
    text.hidden = false;
    text.textContent = '';
    // Even a guide with its own URL can take time to load or fail.
    const download = $('#download');
    download.hidden = true;
    download.removeAttribute('href');
    let problem;
    try {
      await load(file);
    } catch (error) {
      console.error(error);
      problem = "This file didn't load. Select it again to retry.";
    }
    if (current !== selection) return;
    copyButton.hidden = Boolean(problem) || !TEXT.test(file.path) || !file.text;
    if (!problem && file.url) Object.assign(download, { href: file.url, download: nameOf(file), hidden: false });
    const shows = !problem && PICTURE.test(file.path);
    picture.hidden = !shows;
    text.hidden = shows;
    if (shows) Object.assign(picture, { src: file.url, alt: file.path });
    text.textContent = problem ?? file.text ?? 'This kind of file opens in another program. Download it.';
    text.scrollTop = 0;
    if (!still.matches)
      (shows ? picture : text).animate([{ opacity: 0, transform: 'translateY(8px)' }, {}], {
        duration: 260,
        easing: 'ease-out',
      });
  }
  const nameOf = ({ path }) => (path.includes('/') ? path.split('/').pop() : `${name}-${path}`);
  // One stop for the Tab key. The arrow keys move between the files.
  $('#tabs').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (tabs.indexOf(document.activeElement) + step + guides.length) % guides.length;
    show(guides[next]);
    tabs[next].focus();
  });
  copyButton.addEventListener('click', async () => {
    const current = selection;
    const worked = await copy(open.text);
    if (current === selection) copyButton.textContent = worked ? 'Copied' : "Couldn't copy";
  });

  $('#others').hidden = !others.length;
  $('#others').append(
    ...others.map((file) => element('li', {}, element('a', { href: file.url, download: '' }, file.path))),
  );
  show(guides[0]);
}
