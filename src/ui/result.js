// Screens 2 and 3. The box makes the reel, then the reel plays above it and can be changed, saved and shared.
import * as reel from '../conductor.js';
import { LOOKS } from './box.js';
import { $, announceProgress, face, screen, show, still, wait } from './page.js';
import { makePlayer } from './player.js';
import { startLink, startSaving } from './saving.js';
import { startScenes, startLooks } from './scenes.js';
import { startTimeline } from './timeline.js';
import { wordsFor } from './words.js';

const READY = 'Your reel is ready.';
const MUTED = 'Click or tap for sound.';
const A_WHILE = 60_000; // milliseconds before the page says that the voice is slow

export function startResult({ box, voice, video, music, captions, writer }) {
  let job = new AbortController(); // everything that belongs to the reel being made. Leaving the reel cancels it
  let board;
  let look;
  let clips; // the voice, one for each line. With someone's own audio they are there from the start
  let film; // the AI video, when there is one
  let reading = false; // true while the voice is being made
  let starting; // the mix that should start playback, unless someone jumps to a line or pauses first
  const updateLink = startLink();
  let selection = 0;

  const player = makePlayer({
    onSound: () => $('#say').textContent === MUTED && say(READY),
  });
  const scenes = startScenes({
    onJump: (i) => play(board.scenes[i].start),
    onPicture: changePicture,
    edit: () => ({ board, box, voice, say, make, reading, busy: saving.busy }),
    propsOf: (i) => board.scenes[i].props,
  });
  const what = () => ({
    board,
    look: film ? 'film' : look,
    clips,
    film,
    ...music.chosen,
    endLine: $('#endline').checked,
    captions: captions.chosen,
  });
  const timeline = startTimeline({ player, what, busy: () => saving.busy, pause, scenes });
  const saving = startSaving({
    what,
    waiting: () => reading,
    say,
    onStart: pause,
    onEnd: (resume) => (resume ? startPlaying() : sound()),
    narrator: () => voice.chosen?.name,
  });

  // Shows a line of status. Screen readers hear it too, except for the small steps of a percentage.
  function say(text, { aloud = true } = {}) {
    $('#say').textContent = text;
    if (aloud) $('#heard').textContent = text;
  }
  function progress(words, k) {
    say(`${words} ${Math.round(k * 100)}%`, { aloud: false });
    announceProgress(words, k);
  }

  function begin() {
    stop();
    job = new AbortController();
    player.open();
    return job.signal;
  }
  function stop() {
    job.abort();
    $('#save').disabled = false;
    starting = null;
    saving.cancel();
    player.close();
    film?.close();
    film = clips = undefined;
    reading = false;
  }
  async function make({ write }) {
    const signal = begin();
    if (write) {
      show('making');
      say('Writing your script'); // from an idea
      if (!(await writer.write({ engine: write, signal, progress }))) return;
    }
    ({ board, look, clips } = box);
    if (box.filming) return makeFilm(signal);
    show('making');
    const ready = prepare();
    for (const line of ['Reading your script', 'Choosing the pictures', 'Drawing your reel']) {
      say(line);
      await Promise.all([wait(still.matches ? 100 : 520), ready]);
      if (signal.aborted) return;
    }
    // Save is already available while open() mixes the music.
    reading = Boolean(voice.chosen && !clips);
    await open(await ready);
    if (reading && !signal.aborted) await read(signal);
  }
  // Paper needs no download, so there is always a reel. Answers a note when it took the place of the look.
  async function prepare() {
    try {
      await reel.prepare(board, [look]);
    } catch (error) {
      console.error(error);
      look = 'paper';
      return wordsFor(error, 'LOOK_FAILED');
    }
  }
  // Voice first, because the clips must be as long as the words. Then the price, the person's yes, and the clips.
  async function makeFilm(signal) {
    let note;
    try {
      video.check(board);
      show('making');
      say('Reading your script');
      try {
        note = await speak(signal);
      } catch (error) {
        if (signal.aborted) return;
        note = wordsFor(error, 'VOICE_FAILED');
      }
      film = await video.shoot({ board, say, signal });
    } catch (error) {
      if (signal.aborted) return;
      console.error('AI video stopped:', error.code ?? error.name); // never the whole error, it could hold the key
      box.open();
      return video.explain(error);
    }
    if (signal.aborted) return film?.close();
    if (!film) return box.open();
    await open(note);
  }
  async function open(note) {
    show('done');
    document.body.classList.toggle('film', Boolean(film));
    scrollTo(0, 0);
    choose(look);
    changed();
    scenes.fill({ board, pictures: !film });
    saving.label();
    if (reading && !note) progress('Getting the voice ready,', 0);
    else say(note ?? READY);
    const guest = document.body.classList.contains('guest');
    $('#transcript').textContent = guest ? board.scenes.map((scene) => scene.line).join(' ') : '';
    $(guest ? '#own' : '#save').focus({ preventScroll: true });
    if (guest && still.matches) {
      timeline.showPlaying(false);
      return sound();
    }
    await startPlaying();
  }

  // ---------- the voice ----------
  // Replaces the storyboard with one that follows the voice. Answers a note for the person when there is no voice.
  async function speak(signal) {
    const { chosen } = voice;
    if (!chosen || clips) return undefined;
    if (!reel.canRead({ text: box.script, voice: chosen })) return wordsFor({ code: 'NOT_ENGLISH' });
    const began = performance.now();
    const onProgress = (k) => {
      if (signal.aborted || saving.busy) return;
      const slow = performance.now() - began > A_WHILE;
      progress(slow ? wordsFor({ code: 'VOICE_SLOW' }) : 'Getting the voice ready,', k);
    };
    const made = await reel.addVoice(board, chosen, { signal, onProgress });
    signal.throwIfAborted();
    ({ board, clips } = made);
    if (made.seconds > 180) return 'The narration runs over 3 minutes. Only the part that fits will be saved.';
  }
  // The reel already plays with music. When the voice is ready it starts again with the voice in it.
  async function read(signal) {
    const previous = board;
    let note;
    try {
      note = await speak(signal);
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      note = wordsFor(error, 'VOICE_FAILED');
    }
    if (signal.aborted) return;
    reading = false;
    if (clips) {
      timeline.retime(previous, board);
      scenes.retime(board.scenes.length);
      changed();
    }
    if (saving.voiceSettled(note)) return;
    say(note ?? READY);
    if (clips) await (player.playing || starting ? startPlaying() : sound());
  }

  // ---------- playing ----------
  const sound = () => player.load(reel.soundOf(what())).catch(console.error);
  async function startPlaying() {
    const mix = (starting = sound());
    timeline.showPlaying(true);
    await mix;
    if (starting === mix) play(0);
  }
  function play(at) {
    if (screen() !== 'done' || saving.busy) return;
    starting = null;
    player.play(at);
    timeline.showPlaying(true);
  }
  function pause(at) {
    const resume = Boolean(player.playing || starting);
    starting = null;
    player.pause(at);
    timeline.showPlaying(false);
    return resume;
  }
  $('#pause').addEventListener('click', () => {
    if (saving.busy) return;
    if (player.playing || starting) pause();
    else play();
  });
  // ---------- changing ----------
  const showLook = startLooks(LOOKS, change);
  function choose(id) {
    look = id;
    if (!film) box.pick(id);
    showLook(id);
  }
  async function change(id) {
    const { signal } = job;
    const mine = ++selection;
    $('#save').disabled = true;
    try {
      await reel.prepare(board, [id]);
    } catch (error) {
      if (signal.aborted || mine !== selection) return;
      console.error(error);
      return say(wordsFor(error, 'LOOK_FAILED'));
    } finally {
      if (!signal.aborted && mine === selection) $('#save').disabled = false;
    }
    if (signal.aborted || mine !== selection || saving.busy) return;
    choose(id);
    changed();
    await sound();
  }
  async function changePicture(scene, edit) {
    const { signal } = job;
    await reel.setPicture(board, scene, edit);
    if (signal.aborted || scene >= board.scenes.length) return;
    box.board = box.draft(board);
    scenes.fill({ board, pictures: true, focus: [scene, edit.slot] });
    changed();
    await sound();
  }
  $('#endline').addEventListener('change', changed);
  captions.onChange(changed);

  // A finished file and the link belong to the reel as it was, so both are made again.
  function changed() {
    timeline.refresh();
    saving.forget();
    document.dispatchEvent(new Event('draftchange'));
    if (!film) updateLink({ ...what(), script: box.script, board: box.draft(board) });
  }

  // ---------- leaving ----------
  function leave() {
    stop();
    box.board = box.draft(board);
    document.body.classList.remove('guest', 'film');
    box.open();
  }
  face($('#again'), 'Change the words', 'pencil');
  $('#again').addEventListener('click', leave);
  $('#own').addEventListener('click', () => {
    history.replaceState(null, '', location.pathname + location.search);
    leave();
  });
  $('#stop').addEventListener('click', () => {
    const { shooting } = video;
    stop();
    box.open();
    if (shooting) video.explain({ code: 'FILM_STOPPED' });
  });

  return {
    make,
    // Plays the reel that is inside a link. Answers false when the link is damaged.
    // It plays with music only, because a voice is downloaded only after someone asks for it.
    async openLink(hash) {
      const shared = await reel.openLink(hash);
      if (!shared) return false;
      music.restore(shared.mood);
      captions.restore(shared.captions);
      $('#endline').checked = shared.endLine;
      begin();
      box.setScript(shared.script);
      ({ board, look } = shared);
      box.board = board;
      if (!LOOKS.some(({ id }) => id === look)) look = LOOKS[0].id;
      show('making');
      say('Drawing your reel');
      await prepare();
      document.body.classList.add('guest');
      await open(player.silent ? MUTED : undefined);
      return true;
    },
  };
}
