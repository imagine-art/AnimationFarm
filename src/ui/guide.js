// The three things to do with a finished video: watch it, edit it and export it.
import { $, screen } from './page.js';
import { startSmallReel } from './small-reel.js';
import { startSteps } from './steps.js';

export function startGuide() {
  const { body } = document;
  const update = startSteps(choose);
  const busy = () => $('#save').getAttribute('aria-disabled') === 'true';
  let current;

  function mark(step) {
    current = step;
    body.dataset.current = step;
    update(step, 'export');
    $('#advance').textContent = step === 'watch' ? 'Edit' : 'Export';
  }
  function choose(step) {
    if (screen() !== 'done' || busy() || body.classList.contains('guest')) return;
    mark(step);
    $('#export-info').hidden = step !== 'export';
    const editor = body.classList.contains('film') ? '#endline' : '.right h2';
    const action = { watch: '#pause', edit: editor, export: '#save' }[step];
    $(action).focus({ preventScroll: true });
    if (step === 'watch' || (innerWidth > 820 && action !== '#endline')) scrollTo(0, 0);
    else $(action).scrollIntoView({ block: 'center' });
  }

  $('#advance').onclick = () => choose(current === 'watch' ? 'edit' : 'export');
  $('#return-edit').onclick = () => choose('edit');
  $('.right h2').tabIndex = -1;
  $('#export-format').textContent = 'Vertical video · 1080 × 1920 · 30 fps';
  for (const selector of ['#swap', '#scenes', '#endline']) {
    $(selector).addEventListener('click', () => {
      if (!busy() && !body.classList.contains('guest') && current !== 'export') mark('edit');
    });
  }
  $('#pause').addEventListener('click', () => {
    if (current === 'edit') mark('watch');
  });
  document.addEventListener('reelscreen', () => {
    $('#export-info').hidden = true;
    mark('watch');
  });
  mark('watch');
  startSmallReel();
}
