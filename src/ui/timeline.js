// The player owns the clock. A scrub pauses it so the visible frame can be saved as a cover.
import * as reel from '../conductor.js';
import { $, screen } from './page.js';

// How many frames each key moves. The slider's own step is too small to see, and its Page Up is a tenth of the reel.
const FPS = 30;
const KEYS = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: FPS, PageDown: -FPS };

export function timeLabel(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

export function startTimeline({ player, what, busy, pause, scenes }) {
  const pen = $('#reel').getContext('2d');
  const shape = $('#frame-format');
  function resize() {
    const { width, height } = reel.frameSize(shape.value);
    const canvas = pen.canvas;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    canvas.dataset.shape = shape.value;
    $('#export-format').textContent =
      (shape.value === 'portrait' ? 'Vertical video · ' : '') + width + ' × ' + height + ' · 30 fps';
  }
  resize();
  shape.addEventListener('change', resize);
  const seek = $('#seek');
  const position = $('#position');
  const cover = $('#cover');
  const toggle = $('#playback');
  const canvas = $('#pause');
  let fresh = true;
  let drawing = false;

  function refresh() {
    fresh = true;
    cover.disabled = true;
  }
  // A finished voice changes scene lengths. Keep the creator in the scene they paused on.
  function retime(before, after) {
    if (player.playing) return;
    const t = player.time();
    const index = reel.sceneAt(before, t);
    const old = before.scenes[index];
    const next = after.scenes[index];
    const ratio = Math.min(1, Math.max(0, (t - old.start) / old.dur));
    const end = after.duration - 0.02;
    player.pause(next ? Math.min(end, next.start + ratio * next.dur) : end);
  }
  seek.addEventListener('input', () => {
    if (busy()) return;
    pause(seek.valueAsNumber);
    refresh();
  });
  seek.addEventListener('keydown', (event) => {
    const move = KEYS[event.key];
    if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    seek.valueAsNumber = (Math.round(seek.valueAsNumber * FPS) + move) / FPS;
    seek.dispatchEvent(new Event('input'));
  });
  toggle.onclick = () => canvas.click();
  function showPlaying(playing) {
    const action = playing ? 'Pause' : 'Play';
    toggle.setAttribute('aria-label', action + ' preview');
    canvas.setAttribute('aria-label', action + ' the reel');
    toggle.classList.toggle('paused', !playing);
  }
  function showTime(t, duration) {
    const max = String(Math.ceil(duration * 100) / 100);
    if (seek.max !== max) seek.max = max;
    seek.value = String(t);
    const text = timeLabel(t) + ' / ' + timeLabel(Math.round(duration));
    if (text !== position.textContent) position.textContent = text;
    const spoken = player.playing
      ? text.replace(' / ', ' of ')
      : t.toFixed(2) + ' of ' + duration.toFixed(2) + ' seconds';
    if (spoken !== seek.getAttribute('aria-valuetext')) seek.setAttribute('aria-valuetext', spoken);
  }

  async function draw() {
    requestAnimationFrame(draw);
    if (document.hidden || screen() !== 'done' || busy() || drawing || !(player.playing || fresh)) return;
    const { board, look, film, endLine, captions, format } = what();
    if (player.playing && player.time() >= board.duration) player.play(0);
    const t = Math.min(player.time(), board.duration - 0.02);
    fresh = false;
    drawing = true;
    try {
      if (film) await reel.drawFilm(pen, board, film, t, { endLine, captions, format });
      else reel.drawFrame(pen, board, look, t, { endLine, captions, format });
      if (!fresh) {
        showTime(t, board.duration);
        scenes.mark(reel.sceneAt(board, t));
        cover.disabled = false;
      }
    } catch (error) {
      cover.disabled = true;
      console.error(error);
    } finally {
      drawing = false;
    }
  }
  requestAnimationFrame(draw);
  return { showPlaying, refresh, retime };
}
