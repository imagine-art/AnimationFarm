// The page talks to the modules through this file.
import * as catalog from './modules/catalog/index.js';
import { planShots } from './modules/clips/index.js';
export { filmPrice, makeFilm } from './modules/clips/index.js';
import { canDraw, draw, drawEndLine, drawOver, FPS, H, loadShapes, prepare, sceneAt, W } from './modules/draw/index.js';
import { captionChanges, captionStyle } from './modules/draw/index.js';
export { CAPTION_PRESETS, captionStyle } from './modules/draw/index.js';
export { find } from './modules/find/index.js';
export { draft, keepDraft } from './modules/drafts/index.js';
export { isSaved, opened, recent, saved, toggle } from './modules/keep/index.js';
import {
  addOwnPicture,
  hasPicture,
  isOwnName,
  ownPicture,
  ownPictures,
  pathsOf,
  search,
  vocabulary,
} from './modules/pictures/index.js';
import { carryPictures, checkBoard, cuePictures, LIMITS, planScenes, putPicture } from './modules/plan/index.js';
import { languageOf, loadWords, picturesFor } from './modules/plan/index.js';
import { fitLines, isIdea, linesOf } from './modules/plan/lines.js';
import { route } from './modules/route/index.js';
import { storyboard } from './modules/save/storyboard.js';
import { fromLink, toLink } from './modules/share/index.js';
import { makeMusic, mix, openOwnMusic as openMusic } from './modules/sound/index.js';
import { timeLines, trimToLimit } from './modules/timing/index.js';
import { alignOwnAudio, canSpeak, openOwnAudio, speak, statedLength, voices } from './modules/voice/index.js';
import { canRead as voiceCanRead } from './modules/voice/index.js';
export { microphone, recordingLimit } from './modules/voice/microphone.js';
import {
  browserAi,
  computerAi,
  cleanAnswer,
  connect,
  finishConnect,
  pickPictures,
  requestText,
  writeScript,
} from './modules/writer/index.js';

export const FRAME = { width: W, height: H };
export { subtitles } from './modules/save/subtitles.js';
export { narration } from './modules/save/narration.js';
export { canDraw, canSpeak, cleanAnswer, openOwnAudio, prepare, requestText, sceneAt, pathsOf, voices };
// The built-in voice reads English. Only the planner can say whether a Latin-script line is English.
export const canRead = ({ text, voice }) => voiceCanRead({ text, voice, english: languageOf(text) === 'en' });
export { addOwnPicture, browserAi, computerAi, connect, finishConnect, isIdea, loadWords, ownPicture, writeScript };
// ---------- the storyboard ----------
const loadPictures = (names) =>
  loadShapes(Object.fromEntries(names.map((name) => [name, ownPicture(name) ?? pathsOf(name)])));
const picturesIn = (scenes) => scenes.flatMap((s) => s.props.map((p) => p.icon));

// Joins the answers of plan and timing, and keeps the scenes that fit in the longest reel.
function withTiming(board, timing) {
  const { keep } = trimToLimit({ scenes: timing.scenes, seconds: LIMITS.seconds });
  const times = timing.scenes.slice(0, keep);
  const last = times.at(-1);
  return {
    ...board,
    duration: Math.min(last.start + last.dur, LIMITS.seconds),
    scenes: times.map((time, i) => timedScene({ ...board.scenes[i], ...time })),
  };
}

const timedScene = (scene) => ({ ...scene, props: cuePictures(scene) });

// Keep pictures on unchanged lines. With a recording, the audio sets the length and no line is left out.
export function makeBoard(script, before, audio, recording) {
  const legacy = before?.legacyScript === script;
  const all = linesOf(script, legacy);
  const { duration: seconds, scenes } = timeLines({ lines: all });
  const { keep } = audio || recording ? { keep: all.length } : trimToLimit({ scenes, seconds: LIMITS.seconds });
  const english = before?.englishScript === script;
  const plan = planScenes({ lines: fitLines(all.slice(0, keep)), vocabulary, english });
  if (legacy) plan.legacyScript = script; // keep old numbered edits and paid shots until the words change
  if (english) plan.englishScript = script; // the same for pictures from before other languages had their own words
  if (before?.scenes) plan.scenes = carryPictures({ oldScenes: before.scenes, newScenes: plan.scenes });
  loadPictures(picturesIn(plan.scenes));
  const lines = plan.scenes.map((s) => s.line);
  if (audio) return follow(plan, alignOwnAudio({ audio, lines }));
  // A refreshed recording has no sound. Keep its cuts so the same shots still match the paid jobs.
  const clips = recording?.map((duration) => ({ joined: true, audio: { duration } }));
  const timing = timeLines({ lines, clips });
  return { board: withTiming(plan, timing), seconds: recording ? timing.duration : seconds };
}

// Reads the storyboard aloud. The new storyboard follows the voice, and the clips go into the sound.
export async function addVoice(board, voice, { onProgress, signal } = {}) {
  return follow(board, await speak({ lines: board.scenes.map((s) => s.line), voice, onProgress, signal }));
}
function follow(board, clips) {
  const timing = timeLines({ lines: board.scenes.map((s) => s.line), clips });
  const spoken = withTiming(board, timing);
  return { board: spoken, clips: clips.slice(0, spoken.scenes.length), seconds: timing.duration };
}

// Reapply picture timing even for Undo. A voice may have changed the scene's length since the edit.
export async function setPicture(board, index, { slot, icon, restore }) {
  const scene = board.scenes[index];
  const next = restore ? { ...scene, props: restore } : putPicture({ scene, index, slot, icon });
  board.scenes[index] = timedScene(next);
  loadPictures(picturesIn([next]));
  await prepare(board);
}

// The person's own pictures come first until they type a word. Words in the language of the script are found too.
export const searchPictures = ({ text }) => [
  ...new Set([...(text.trim() ? [] : ownPictures().toReversed()), ...search({ text }), ...picturesFor(text)]),
];
// ---------- pictures from the AI that wrote the script ----------
// The lines go to the service that wrote them. Answers what usePictures needs, or throws.
export async function betterPictures({ script, ...account }) {
  const { scenes } = makeBoard(script).board;
  const picked = await pickPictures({ lines: scenes.map((s) => s.line), names: Object.keys(vocabulary), ...account });
  return scenes.map((s, i) => ({ line: s.line, had: picturesIn([s]), icons: picked[i] })).filter((b) => b.icons.length);
}
// Changes the board it is given. A picture that the person swapped stays, and so does a line that is not in the script.
// Answers whether any of the lines was there.
export function usePictures(board, better) {
  let found = false;
  board.scenes.forEach((scene, index) => {
    const match = better.find((b) => b.line === scene.line);
    if (!match) return;
    found = true;
    if (picturesIn([scene]).join() !== match.had.join()) return;
    const put = (scene, icon, slot) => putPicture({ scene, index, slot, icon });
    const next = match.icons.reduce(put, scene);
    board.scenes[index] = timedScene(next.props.length > match.icons.length ? put(next, null, 1) : next);
  });
  loadPictures(picturesIn(board.scenes));
  return found;
}
// ---------- links ----------
// The browser can hand back an old or damaged draft after visiting a writing service.
// The person's own pictures are gone after that visit, so those scenes come back without them.
export function readDraft(value) {
  const { board } = checkBoard(value);
  for (const scene of board?.scenes ?? [])
    scene.props = scene.props.filter(({ icon }) => !isOwnName(icon) || ownPicture(icon));
  return board && picturesIn(board.scenes).every(hasPicture) ? board : null;
}

// Drafts and links keep picture changes but never the person's own files.
export function swapsOf(script, board) {
  const own = makeBoard(script, { legacyScript: board.legacyScript, englishScript: board.englishScript }).board;
  return board.scenes.flatMap((scene, i) => {
    const original = own.scenes[i];
    if (original?.line !== scene.line) return []; // a recording can hold more lines than the link opens
    const changes = scene.props.flatMap(({ icon }, slot) =>
      original.props[slot]?.icon === icon || isOwnName(icon) ? [] : [[i, slot, icon]],
    );
    if (original.props.length > scene.props.length) changes.push([i, 1, null]);
    return changes;
  });
}
export const hasUploads = (board) => picturesIn(board.scenes).some(isOwnName);

export function makeLink({ script, look, board, mood, captions, endLine, start }) {
  const swaps = board ? swapsOf(script, board) : [];
  if (mood === 'own') mood = 'auto';
  if (captions) captions = captionChanges(captions) ?? (start ? {} : undefined);
  const cuts = swaps.length && board.legacyScript !== script ? 2 : undefined;
  const words = board?.englishScript !== script && languageOf(script) !== 'en' ? 2 : undefined;
  return toLink({ script: script.slice(0, LONGEST_IN_LINK), look, swaps, cuts, words, mood, captions, endLine, start });
}
const LONGEST_IN_LINK = 12_000; // letters. A reel uses 4,000 at most

export async function draftBoard({ script, look, swaps, cuts, words }) {
  const legacyScript = !cuts && (swaps.length || look === 'film') ? script : undefined;
  await loadWords(script);
  const { board } = makeBoard(script, { legacyScript, englishScript: words ? undefined : script });
  for (const [index, slot, icon] of swaps)
    if (board.scenes[index] && (icon === null || hasPicture(icon)))
      board.scenes[index] = timedScene(putPicture({ scene: board.scenes[index], index, slot, icon }));
  loadPictures(picturesIn(board.scenes));
  return board;
}

// A link can override the look's caption settings. Damaged or unknown links return null.
export async function openLink(hash) {
  const link = await fromLink(hash);
  if (!link || !Object.hasOwn(TURN, link.look) || !link.swaps.every(([, , name]) => name === null || hasPicture(name)))
    return null;
  const { script, look, mood = 'auto', endLine = true } = link;
  const styled = link.captions !== undefined;
  const captions = link.captions === false ? false : captionStyle(link.captions);
  const board = await draftBoard(link);
  return captions !== null && checkBoard(board).ok ? { script, look, board, mood, captions, endLine, styled } : null;
}

// ---------- the directory ----------
const base = import.meta.env?.BASE_URL ?? './';
export const openFront = (signal) => catalog.openFront({ base, signal });
export const openCategory = (id, signal) => catalog.openCategory({ base, id, signal });
export const openCreators = (id, page, signal) => catalog.openCreators({ base, id, page, signal });
export const openCreator = (id, signal) => catalog.openCreator({ base, id, signal });
export const { openGuide, openInside } = catalog;

export const styleOf = async ({ kind, id }) => (await (kind === 'creator' ? openCreator(id) : openCategory(id))).style;

// A recipe or category uses a drawn look, generated film, or has no renderer yet.
export function makerOf({ pictures = [], renderer }) {
  const look = renderer?.id ?? renderer;
  if (Object.hasOwn(TURN, look ?? '') && canDraw(look)) return look;
  return pictures.includes('generated') ? 'film' : null;
}
export const planOf = (work) =>
  route({ ...work, idea: isIdea(work), canDraw: ![null, 'film'].includes(makerOf(work.recipe)) });
// The part of an address that brings words along to the board. The rest of the address says whose style it is.
export const startLink = ({ look, ...choices }) =>
  makeLink({ ...choices, look: Object.hasOwn(TURN, look) ? look : 'paper', start: true });

// ---------- one frame ----------
const END = 1.5; // seconds that the closing line shows
function closing(ctx, board, look, t, { endLine, captions }) {
  if (endLine && t >= board.duration - END) drawEndLine(ctx, look, captions);
}
export function drawFrame(ctx, board, look, t, { small, endLine, captions } = {}) {
  draw(ctx, board, look, t, { small, captions });
  closing(ctx, board, look, t, { endLine, captions });
}
export async function drawFilm(ctx, board, film, t, { endLine, captions } = {}) {
  const at = Math.max(
    0,
    film.shots.findLastIndex((s) => t >= s.start),
  );
  drawOver(ctx, board, await film.frame(at, t - film.shots[at].start), t, { captions });
  closing(ctx, board, 'film', t, { endLine, captions });
}

// ---------- AI video with ImagineArt ----------
// look: what a style says about its look, in style.json
export const shotsOf = (board, { name, look }) =>
  planShots({
    lines: board.scenes.map((s) => ({ text: s.line, start: s.start, seconds: s.dur })),
    title: board.title,
    style: `${name}. ${look.texture} ${look.light} ${look.motion} ${look.camera}`,
  });
// ---------- sound and saving ----------
const TURN = {
  toy: 'slide',
  clay: 'slide',
  paper: 'tear',
  cartoon: 'slide',
  stickman: 'strip',
  chalk: 'strip',
  pixel: 'hop',
};
const ENTER = { pop: 'pop', drop: 'drop', float: 'rise' };
const effectsOf = (board, look) =>
  look === 'film'
    ? []
    : board.scenes.flatMap((s, i) => [
        ...(i ? [{ at: s.start, kind: TURN[look] }] : []),
        ...s.props.map((p, n) => ({ at: s.start + (p.start ?? 0.25 + n * 0.35), kind: ENTER[p.motion] ?? 'pop' })),
      ]);

// File => the person's own music, which the functions below take as `track`. It goes with the mood 'own'.
export const openOwnMusic = async (file) => openMusic({ file, stated: await statedLength(file) });
export const musicSample = (look, mood, track) => makeMusic({ seconds: 6, look, mood, track });

export async function soundtrack(board, look, clips = [], mood = 'auto', track) {
  const music = await makeMusic({ seconds: board.duration, look, mood, track });
  const voice = clips.map((clip, i) => ({ at: board.scenes[i].speakAt, audio: clip.audio }));
  return mix({ seconds: board.duration, music, voice, effects: effectsOf(board, look) });
}

export const soundOf = ({ board, look, clips, mood, track }) => soundtrack(board, look, clips, mood, track?.audio);

export async function saveStoryboard({ board, look, film, signal, onProgress }) {
  signal.throwIfAborted();
  const reader = film && { shots: film.shots, ...(await film.fork()) };
  const drawFrame = reader
    ? (ctx, time) => drawFilm(ctx, board, reader, time, { captions: false })
    : (ctx, time) => draw(ctx, board, look, time, { small: true });
  return storyboard({ board, ...FRAME, drawFrame, signal, onProgress }).finally(() => reader?.close());
}

// Answers { blob, name }. The name comes from the first words, with plain letters only.
export async function saveReel({ board, look, clips, mood, track, film, endLine, captions, onProgress, signal }) {
  const [{ saveVideo }, audio] = await Promise.all([
    import('./modules/save/index.js'),
    soundOf({ board, look, clips, mood, track }),
    film ? null : prepare(board, [look]),
  ]);
  signal?.throwIfAborted();
  const { blob, extension } = await saveVideo({
    ...FRAME,
    seconds: board.duration,
    fps: FPS,
    audio,
    drawFrame: (ctx, t) =>
      film
        ? drawFilm(ctx, board, film, t, { endLine, captions })
        : drawFrame(ctx, board, look, t, { endLine, captions }),
    onProgress,
    signal,
  });
  return { blob, name: `${fileName(board.scenes[0].line)}.${extension}` };
}
export function fileName(line) {
  const plain = line
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f'’]/g, '');
  return ['animationfarm', ...(plain.match(/[a-z0-9]+/g)?.slice(0, 4) ?? [])].join('-');
}
