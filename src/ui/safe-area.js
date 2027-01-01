import { FRAME } from '../conductor.js';
import { $ } from './page.js';

const EDGES = ['top', 'right', 'bottom', 'left'];
const clamp = (value) => (Number.isFinite(value) ? Math.max(0, Math.min(40, value)) : 0);

export function startSafeArea(refresh) {
  const toggle = $('#safe-toggle');
  const guide = $('#safe-guide');
  const margins = $('#safe-margins');
  const warning = $('#safe-warning');
  const inputs = Object.fromEntries(EDGES.map((edge) => [edge, $('#safe-' + edge)]));
  const values = () => Object.fromEntries(EDGES.map((edge) => [edge, clamp(inputs[edge].valueAsNumber)]));
  function changed() {
    guide.hidden = margins.hidden = !toggle.checked;
    for (const [edge, value] of Object.entries(values())) guide.style.setProperty('--safe-' + edge, value + '%');
    if (!toggle.checked) {
      warning.textContent = '';
      guide.removeAttribute('data-warning');
    }
    refresh();
  }
  toggle.addEventListener('change', changed);
  for (const input of Object.values(inputs)) {
    input.addEventListener('input', changed);
    input.addEventListener('change', () => {
      // The input event already updated the guide. Blurring the field to click Cover
      // must not disable the button between pointer down and click.
      input.value = clamp(input.valueAsNumber);
    });
  }
  return {
    get enabled() {
      return toggle.checked;
    },
    inspect(bounds) {
      if (!toggle.checked) return;
      const { top, right, bottom, left } = values();
      const edges = {
        top: (FRAME.height * top) / 100,
        right: FRAME.width * (1 - right / 100),
        bottom: FRAME.height * (1 - bottom / 100),
        left: (FRAME.width * left) / 100,
      };
      const outside = bounds.some(
        (b) => b.top < edges.top || b.right > edges.right || b.bottom > edges.bottom || b.left < edges.left,
      );
      guide.toggleAttribute('data-warning', outside);
      const text = outside
        ? 'Captions overlap a keep-clear area.'
        : bounds.length
          ? 'Captions fit inside the guides.'
          : 'No captions in this frame.';
      if (warning.textContent !== text) warning.textContent = text;
    },
  };
}
