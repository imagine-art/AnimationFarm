import { musicSample } from '../conductor.js';
import { $ } from './page.js';

export function startMusic({ look }) {
  const menu = $('#music');
  const button = $('#sample');
  let current;

  function stop() {
    current?.close().catch(() => {});
    current = undefined;
    button.textContent = 'Play sample';
    button.disabled = menu.value === 'none';
  }

  button.addEventListener('click', async () => {
    if (current) return stop();
    let player;
    try {
      player = current = new AudioContext();
      button.textContent = 'Stop sample';
      const buffer = await musicSample(look(), menu.value);
      if (current !== player) return; // left this step or changed the music while it was rendering
      const source = player.createBufferSource();
      source.buffer = buffer;
      source.connect(player.destination);
      source.onended = () => {
        if (current === player) stop();
      };
      source.start();
    } catch {
      if (current !== player) return;
      stop();
      $('#heard').textContent = 'Could not play the music sample.';
    }
  });
  menu.addEventListener('change', () => {
  stop();
  document.dispatchEvent(new Event('draftchange'));
  });
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => document.hidden && stop());
  stop();
  return {
    stop,
    restore(mood) {
      menu.value = [...menu.options].some((option) => option.value === mood) ? mood : 'auto';
      menu.dispatchEvent(new Event('change', { bubbles: true }));
    },
    get mood() {
      return menu.value;
    },
  };
}
