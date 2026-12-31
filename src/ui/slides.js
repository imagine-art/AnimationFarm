// The window that saves a reel as pictures to swipe through: a ZIP of pictures, a PDF, or straight to another app.
import * as reel from '../conductor.js';
import { $, download, element, openDialog } from './page.js';

const INSTAGRAM = 20; // pictures in one post
const TIKTOK = 35;

// what() answers the reel as it is now. onOpen() pauses it.
export function startSlides({ what, onOpen }) {
  const dialog = $('#slides-dialog');
  const list = $('#slides-list');
  const say = $('#slides-say');
  const share = $('#slides-share');
  const buttons = [$('#slides-zip'), $('#slides-pdf'), share];
  const phone = matchMedia('(pointer: coarse)').matches;
  let tiles = []; // one for each scene: { number, tick, picture }
  let settings; // the reel, from the moment that the window opened
  let made; // { pictures, shape }, once every slide is there
  let job;

  const chosen = () => tiles.filter(({ tick }) => tick.checked);
  const shape = () => $('#slides-shape input:checked').value;
  const slides = (count) => `${count} ${count === 1 ? 'slide' : 'slides'}`;

  function open() {
    onOpen();
    settings = what();
    const { scenes, duration } = settings.board;
    tiles = scenes.flatMap(({ line, start }, number) => (start < duration ? [tile(line, number)] : []));
    list.replaceChildren(...tiles.map(({ item }) => item));
    openDialog(dialog);
    list.scrollTop = 0;
    make();
  }
  function tile(line, number) {
    const tick = element('input', { type: 'checkbox', checked: true, onchange: make });
    tick.setAttribute('aria-label', `Slide for “${line}”`);
    const picture = element('img', { alt: '' });
    return { number, tick, picture, item: element('li', {}, element('label', {}, picture, tick)) };
  }

  // Makes the slides again after every change, so that what is on the screen is what gets saved.
  async function make() {
    job?.abort();
    const { signal } = (job = new AbortController());
    made = undefined;
    for (const button of buttons) button.disabled = true;
    list.dataset.shape = shape();
    const scenes = chosen().map(({ number }) => number);
    if (!scenes.length) return (say.textContent = 'Choose at least one slide.');
    say.textContent = `Making ${slides(scenes.length)}`;
    const request = {
      ...settings,
      scenes,
      shape: shape(),
      words: $('#slides-words').checked,
      numbers: $('#slides-numbers').checked,
      signal,
      onSlide: (blob, number) => put(tiles.find((one) => one.number === number).picture, blob),
    };
    try {
      const pictures = await reel.makeSlides(request);
      if (signal.aborted) return;
      made = { pictures, shape: request.shape };
      for (const button of buttons) button.disabled = false;
      say.textContent = ready(pictures.length);
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      say.textContent = 'Could not make the slides. Close this window and try again.';
    }
  }
  function ready(count) {
    if (count <= INSTAGRAM) return `${slides(count)}, ready to save.`;
    const most = count <= TIKTOK ? '' : ` and TikTok up to ${TIKTOK}`;
    return `${slides(count)}. Instagram takes up to ${INSTAGRAM} in one post${most}. Click a slide to leave it out.`;
  }
  function put(picture, blob) {
    if (picture.src) URL.revokeObjectURL(picture.src);
    picture.src = URL.createObjectURL(blob);
  }

  const name = () => reel.fileName(settings.board.scenes[0].line) + '-slides';
  $('#slides-zip').addEventListener('click', async () => {
    const { pictures } = made;
    const file = `${name()}.zip`; // the window can be closed while the file is being made
    download(new File([await reel.slidesZip(pictures, name())], file, { type: 'application/zip' }));
    say.textContent = `Saved to your downloads. The ZIP has ${pictures.length === 1 ? '1 picture' : `${pictures.length} pictures`} in it.`;
  });
  $('#slides-pdf').addEventListener('click', async () => {
    const file = `${name()}.pdf`;
    const pdf = await reel.slidesPdf(made.pictures, { ...made, title: settings.board.title });
    download(new File([pdf], file, { type: 'application/pdf' }));
    say.textContent = 'Saved to your downloads as a PDF.';
  });
  // A phone hands the pictures to another app, because a ZIP is hard to open there.
  const files = () =>
    made.pictures.map((blob, i) => new File([blob], reel.slideName(name(), i), { type: 'image/jpeg' }));
  const probe = [new File(['.'], 'slide.jpg', { type: 'image/jpeg' })];
  share.hidden = !(phone && navigator.canShare?.({ files: probe }));
  share.addEventListener('click', () => {
    // Closing the share sheet is a choice, so it shows no message.
    navigator.share({ files: files() }).catch((error) => {
      if (error.name === 'AbortError') return;
      console.error(error);
      say.textContent = 'This phone could not share the slides. Save them instead.';
    });
  });

  for (const input of dialog.querySelectorAll('#slides-choices input')) input.addEventListener('change', make);
  dialog.addEventListener('close', () => {
    job?.abort();
    for (const { picture } of tiles) if (picture.src) URL.revokeObjectURL(picture.src);
    list.replaceChildren();
    tiles = [];
    settings = made = undefined;
  });
  $('#slides').addEventListener('click', open);
}
