import { microphone, recordingLimit } from '../conductor.js';
import { keepAwake } from './awake.js';
import { $, openDialog } from './page.js';

const stamp = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

export function startNarration({ script, beforeOpen, keep }) {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode || !window.AudioContext) return;
  const open = $('#record-voice');
  const dialog = $('#record-dialog');
  const note = $('#mic-note');
  const read = $('#read-along');
  const begin = $('#begin-take');
  const pause = $('#pause-take');
  const end = $('#end-take');
  const listen = $('#listen-take');
  const use = $('#keep-take');
  const canvas = $('canvas', dialog);
  const pen = canvas.getContext('2d');
  let session, player, take, letSleep;
  let paused = false;

  function meter(seconds, peak) {
    $('#elapsed').textContent = stamp(seconds) + ' / ' + stamp(recordingLimit);
    const { width, height } = canvas;
    if (!seconds) return pen.clearRect(0, 0, width, height);
    pen.globalCompositeOperation = 'copy';
    pen.drawImage(canvas, -6, 0);
    pen.globalCompositeOperation = 'source-over';
    const size = Math.max(2, Math.sqrt(Math.min(1, peak)) * height);
    pen.fillRect(width - 6, (height - size) / 2, 4, size);
  }

  // A phone that goes to sleep while somebody is reading pauses the take.
  function stayAwake(on) {
    if (on) letSleep ??= keepAwake();
    else {
      letSleep?.();
      letSleep = null;
    }
  }
  function show(state, message) {
    stayAwake(state === 'recording');
    dialog.toggleAttribute('data-held', state !== 'idle'); // a stray tap would throw the take away
    begin.hidden = state !== 'idle' && state !== 'review';
    begin.textContent = take ? 'Record again' : 'Start recording';
    pause.hidden = end.hidden = state !== 'recording';
    pause.textContent = paused ? 'Resume' : 'Pause';
    listen.hidden = use.hidden = state !== 'review';
    note.textContent = message;
  }
  function stopListening() {
    player?.close().catch(() => {});
    player = null;
    listen.textContent = 'Listen';
  }
  function reset() {
    stopListening();
    stayAwake(false);
    session?.close();
    session = take = null;
    paused = false;
    meter(0, 0);
  }
  open.hidden = false;
  open.onclick = () => {
    beforeOpen();
    reset();
    read.textContent = script() || 'You can add your script in the editor after recording.';
    show('idle', 'Your audio stays on this device. Pause briefly between sentences to help time the captions.');
    openDialog(dialog);
    read.scrollTop = 0;
    pen.fillStyle = getComputedStyle(canvas).color;
    begin.focus();
  };
  dialog.addEventListener('close', reset);
  function leave() {
    if (dialog.open) {
      reset();
      dialog.close();
    }
  }
  window.addEventListener('pagehide', leave);
  document.addEventListener('reelscreen', leave);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    stopListening();
    if (session && !pause.hidden && !paused) pause.click();
  });

  begin.onclick = () => {
    reset();
    show('waiting', 'Waiting for microphone access…');
    session = microphone({
      ready() {
        show('recording', 'Recording. Stops automatically at three minutes.');
        pause.focus();
        if (document.hidden) pause.click();
      },
      progress: meter,
      failed(message) {
        session = null;
        show('idle', message);
        begin.focus();
      },
      done(audio) {
        session = null;
        take = audio;
        show('review', 'Listen back before replacing the voice in your reel.');
        listen.focus();
      },
    });
  };
  pause.onclick = () => {
    paused = !paused;
    session.pause(paused);
    show('recording', paused ? 'Paused. Resume when you’re ready.' : 'Recording.');
  };
  end.onclick = () => {
    show('waiting', 'Finishing your recording…');
    session.stop();
  };
  listen.onclick = async () => {
    if (player) return stopListening();
    let current;
    try {
      current = player = new AudioContext();
      const source = current.createBufferSource();
      source.buffer = take;
      source.connect(current.destination);
      source.onended = () => {
        if (current === player) stopListening();
      };
      source.start();
      listen.textContent = 'Stop listening';
      await current.resume();
    } catch {
      if (current !== player) return;
      stopListening();
      note.textContent = 'Could not play the recording. Check your audio output and try again.';
    }
  };
  use.onclick = () => {
    keep(take);
    dialog.close();
  };
}
