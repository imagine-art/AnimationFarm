// The box at the top of the homepage. Somebody chooses a category or a creator, writes what the video says if they
// already know it, and goes on to the board.
import * as reel from '../conductor.js';
import { face } from './embeds.js';
import { $, icon } from './page.js';
import { startPicker } from './picker.js';
import { boardOf, thumb } from './tiles.js';

export function startComposer({ categories, creators }) {
  if (!categories.some(reel.makerOf)) return;
  const [form, field, pick, panel, button, need] = ['#composer', '#idea', '#pick', '#styles', '#make', '#need'].map(
    (name) => $(name),
  );
  let chosen;

  const picker = startPicker({
    box: panel,
    choose(item) {
      chosen = item;
      picker.mark(item);
      need.hidden = true;
      pick.replaceChildren(item.creator ? face(item.creator) : thumb(item.category), item.name, icon('open'));
      pick.setAttribute('aria-label', `Copying ${item.name}`);
      panel.hidePopover();
      (field.value.trim() ? button : field).focus();
    },
  });
  picker.fill({ categories, creators });
  pick.replaceChildren('Choose a category or creator', icon('open'));
  panel.addEventListener('toggle', (e) => {
    pick.setAttribute('aria-expanded', String(e.newState === 'open'));
    if (e.newState === 'open') picker.focus();
  });

  field.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    form.requestSubmit(button);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!chosen) {
      need.textContent = 'Choose a category or a creator first.';
      need.hidden = false;
      return panel.showPopover();
    }
    const script = field.value.trim();
    location.assign(boardOf(chosen) + (script ? await reel.startLink({ script, look: chosen.look }) : ''));
  });
  form.hidden = false;
}
