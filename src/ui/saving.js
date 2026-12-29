// The Save video button, and Share on devices that have a share sheet.
import * as reel from '../conductor.js';
import { keepAwake } from './awake.js';
import { $, announceProgress, copy, element, face } from './page.js';
import { timeLabel } from './timeline.js';
import { wordsFor } from './words.js';

export function startSaving({ what, waiting, say, onStart, onEnd, narrator }) {
  const button = $('#save');
  const share = $('#share');
  face(share, 'Share', 'share');
  let job = null; // set while a video is being saved
  let file = null; // the last finished video, kept for Share
  let voiceNotice;
  const files = startFiles(what);

  function describe() {
    if (job || document.body.dataset.state !== 'done') return;
    const { board, clips, track, endLine } = what();
    const time = timeLabel(Math.round(board.duration));
    const count = board.scenes.length;
    $('#export-time').textContent = `${time} · ${count} ${count === 1 ? 'scene' : 'scenes'}`;
    $('#export-voice').textContent = waiting()
      ? 'Still preparing. Wait to include it.'
      : clips?.length
        ? narrator()
        : narrator()
          ? 'Unavailable. This file will have no narration.'
          : 'None';
    $('#export-music').textContent = track?.name ?? $('#music').selectedOptions[0].textContent;
    $('#export-credit').textContent = endLine ? 'On' : 'Off';
    files.describe(clips, waiting());
  }

  function label() {
    if (job) return;
    const early = waiting(); // waiting for the voice is the better choice, so saving without it is the quiet button
    face(button, early ? 'Save without the voice' : 'Save video', 'download');
    button.classList.toggle('soft', early || document.body.classList.contains('guest'));
  }
  // Nothing that is in the picture may change while the video is being made.
  function lock(on) {
    button.setAttribute('aria-disabled', String(on)); // keep keyboard focus here. The click handler guards against a second save.
    for (const part of ['#swap', '#scenes', '#extras', '#steps', '#advance', '#timeline', '#export-info'])
      $(part).inert = on;
  }
  function forget() {
    files.cancelDrawing();
    file = null;
    share.hidden = true;
    describe();
  }

  button.addEventListener('click', async () => {
    if (job) return;
    const early = waiting();
    voiceNotice = null;
    const settings = what();
    const mine = (job = new AbortController());
    forget();
    const resume = onStart();
    lock(true);
    button.textContent = 'Saving, 0%';
    announceProgress('Saving,', 0);
    const letGo = keepAwake();
    let words;
    try {
      const { blob, name } = await reel.saveReel({
        ...settings,
        signal: mine.signal,
        onProgress: (k) => {
          if (job !== mine) return;
          button.textContent = `Saving, ${Math.round(k * 100)}%`;
          announceProgress('Saving,', k);
        },
      });
      if (job !== mine) return;
      file = new File([blob], name, { type: blob.type });
      download(file);
      share.hidden =
        settings.clips !== what().clips ||
        !(matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] }));
      words = name.endsWith('.webm') ? 'Saved to your downloads as a WebM file.' : 'Saved to your downloads.';
      if (early)
        words =
          voiceNotice && !what().clips
            ? 'Saved without narration.'
            : 'Saved without narration. Save again when the voice is ready to include it.';
    } catch (error) {
      if (job !== mine) return;
      console.error(error);
      words = wordsFor(error, 'SAVE_FAILED');
    } finally {
      letGo();
    }
    job = null;
    lock(false);
    label();
    describe();
    say(voiceNotice ? words + ' ' + voiceNotice : words);
    await onEnd(resume);
  });

  share.addEventListener('click', () => {
    // Closing the share sheet is a choice, so it shows no message.
    navigator.share({ files: [file] }).catch((error) => error.name !== 'AbortError' && console.error(error));
  });

  return {
    label,
    forget,
    voiceSettled(note) {
      if (job) voiceNotice = note;
      else {
        label();
        describe();
      }
      return Boolean(job);
    },
    get busy() {
      return job !== null;
    },
    cancel() {
      job?.abort();
      job = null;
      files.reset();
      forget();
      lock(false);
      label();
    },
  };
}

function download(file) {
  const url = URL.createObjectURL(file);
  element('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// All files come from the current reel. Never fetch the voice again or generate a new image.
function startFiles(what) {
  const status = $('#download-status');
  const voice = $('#narration');
  const captions = $('#subtitles');
  const [sheet, gif] = [$('#storyboard'), $('#gif')];
  let drawing;
  let session = 0;
  function cancelDrawing() {
    if (!drawing) return;
    drawing.abort();
    drawing = undefined;
    status.textContent = '';
  }
  function bind(id, label, extension, make) {
    const button = $(id);
    let pending;
    button.onclick = async () => {
      if (pending === session) return;
      const { board, clips } = what();
      const token = (pending = session);
      status.textContent = 'Preparing ' + label.toLowerCase() + '…';
      try {
        const blob = await make(board, clips);
        if (token !== session) return;
        if (!blob?.size) throw new Error('Empty file');
        const name = reel.fileName(board.scenes[0].line) + '.' + extension;
        download(new File([blob], name, { type: blob.type }));
        status.textContent = label + ' saved to your downloads.';
      } catch {
        if (token === session) status.textContent = 'Could not save that file. Please try again.';
      } finally {
        if (token === pending) pending = null;
      }
    };
  }
  bind('#cover', 'Cover image', 'png', () => new Promise((done) => $('#reel').toBlob(done)));
  bind('#subtitles', 'Captions', 'srt', (board) => new Blob([reel.subtitles(board)], { type: 'application/x-subrip' }));
  bind('#script-txt', 'Script', 'txt', (board) => {
    const text = board.scenes.map((scene) => scene.line).join('\n');
    return new Blob([text], { type: 'text/plain;charset=utf-8' });
  });
  bind('#narration', 'Voice track', 'wav', reel.narration);
  // Files that take a while. One at a time, and a change to the reel stops it.
  function draw(id, { name, ending, saved, make }) {
    const button = $(id);
    button.onclick = async () => {
      if (drawing || button.disabled) return;
      const mine = (drawing = new AbortController());
      const settings = what();
      status.textContent = `Preparing the ${name}…`;
      try {
        const blob = await make({
          ...settings,
          signal: mine.signal,
          onProgress: (fraction) => {
            if (drawing === mine) status.textContent = `Preparing the ${name}, ${Math.round(fraction * 100)}%`;
          },
        });
        if (drawing !== mine) return;
        download(new File([blob], reel.fileName(settings.board.scenes[0].line) + ending, { type: blob.type }));
        status.textContent = saved(blob);
      } catch {
        if (drawing === mine) status.textContent = `Could not save the ${name}. Please try again.`;
      } finally {
        if (drawing === mine) drawing = undefined;
      }
    };
  }
  draw('#storyboard', {
    name: 'storyboard',
    ending: '-storyboard.html',
    saved: () => 'Storyboard saved. Open it in a browser to print or save as PDF.',
    make: reel.saveStoryboard,
  });
  draw('#gif', {
    name: 'GIF',
    ending: '.gif',
    saved: ({ size }) => `GIF saved to your downloads. It is ${(size / 1e6).toFixed(1)} MB.`,
    make: (settings) =>
      reel.saveGif({ ...settings, at: $('#seek').valueAsNumber, seconds: Number($('#gif-length').value) }),
  });
  return {
    cancelDrawing,
    describe(clips, waiting) {
      voice.hidden = !clips?.length;
      captions.disabled = waiting;
      sheet.disabled = gif.disabled = waiting;
      const timing = waiting
        ? ' Caption timing will be ready with the voice.'
        : clips?.[0]?.joined
          ? ' Caption timing is estimated for your recording.'
          : '';
      $('#download-hint').textContent =
        'Drag the slider under the video to choose a cover and where the GIF starts.' + timing;
    },
    reset() {
      cancelDrawing();
      session++;
      status.textContent = '';
    },
  };
}

// Prepare the current link ahead of time so copying it takes only one click.
export function startLink() {
  let link;
  const offerLink = () => face($('#link'), 'Copy a link to this reel', 'link');
  offerLink();
  $('#link').addEventListener('click', async () => {
    const worked = await copy(location.href.split('#')[0] + (await link));
    if (worked) face($('#link'), 'Link copied', 'check');
    else face($('#link'), 'This browser did not allow copying');
    setTimeout(offerLink, 3000);
  });

  return (settings) => {
    link = reel.makeLink(settings);
  };
}
