// Under the script, when two people talk in it: a switch that makes it a conversation, and a voice for each of them.
import * as reel from '../conductor.js';
import { $, element } from './page.js';

const names = (list) => list.flatMap((name, i) => [...(i ? [' and '] : []), element('bdi', {}, name)]);

export function startSpeakers({ box, voice }) {
  const part = $('#talk');
  const tick = $('#talking');
  const note = $('#talk-note');
  const menus = [0, 1].map((i) => $(`#speaker-${i}`));

  tick.addEventListener('change', () => (box.talk = tick.checked));
  menus.forEach((menu, i) => menu.addEventListener('change', () => voice.cast(i, menu.value)));

  function refresh() {
    const speakers = reel.speakersOf(box.script);
    part.hidden = !speakers;
    if (!speakers) return;
    tick.checked = box.talk;
    $('#talk-names').replaceChildren(...names(speakers));
    const { chosen, options, pair } = voice;
    const read = box.talk && Boolean(pair);
    $('#cast').hidden = !read;
    if (!box.talk) note.textContent = 'Each of them gets a character and a voice, and their names are not read aloud.';
    else if (read) note.textContent = 'Their names are not read aloud.';
    else if (chosen) note.textContent = 'Your own audio is the voice of both.';
    else note.textContent = 'To hear them, choose a voice under Voice and music.';
    if (!read) return;
    menus.forEach((menu, i) => {
      $(`label[for=${menu.id}] bdi`).textContent = speakers[i];
      if (menu.length !== options.length) menu.replaceChildren(...options.map(([id, name]) => new Option(name, id)));
      menu.value = pair[i];
    });
  }
  document.addEventListener('voiceopened', refresh);
  return { refresh };
}
