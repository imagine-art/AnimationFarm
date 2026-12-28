// Job: decide when each line and word happens.
// In:  { lines: ['Coffee has a fake key.', ...], clips?: [{ audio: { duration }, words: [{ text, start, end }], mouth?, joined? }] }
// Out: { duration, scenes: [{ start, dur, words: [{ text, start, end }], speakAt, mouth? }] }   seconds
// aloud        In: a text   Out: the same with its numbers in words, to measure how long they take. See aloud.js
// trimToLimit  In: { scenes: [{ dur }], seconds }   Out: { keep, dropped }, both numbers of scenes
// Word times count from the start of their own scene. With clips, scenes last as long as the voice.
// Clips that are `joined` come from one recording, so nothing may come between them. A line without a clip is a guess.

import { aloud } from './aloud.js';
export { aloud };

const LEAD = 0.15;
const TAIL = 0.45;
const SHORTEST = 2.4;
const VOICE_TAIL = 0.3;
const VOICE_SHORTEST = 1.6;
const LIMIT = 180;
const EPSILON = 1e-9; // adding up the scenes can leave a fraction of an audio sample past the limit

const split = (line) => line.trim().split(/\s+/);

// Guesses from word length. Without a voice people read the captions, and "1976" is as quick to read as it looks.
const reading = (text) => 0.2 + text.length * 0.035;
const speaking = (text) => split(aloud(text)).reduce((sum, word) => sum + reading(word), 0);
function guess(texts, lasts = reading) {
  let at = 0;
  return texts.map((text) => ({ text, start: at, end: (at += lasts(text)) }));
}
// The voice's own times when it said the same number of words. Otherwise the guess, stretched to fit the clip.
function follow(texts, clip) {
  const length = clip.audio.duration;
  const said = clip.words ?? [];
  if (said.length === texts.length)
    return texts.map((text, i) => ({ text, start: said[i].start, end: said[i + 1]?.start ?? length }));
  const words = guess(texts, speaking);
  const k = length / words.at(-1).end;
  return words.map((w, i) => ({ text: w.text, start: w.start * k, end: i === words.length - 1 ? length : w.end * k }));
}

export function timeLines({ lines, clips }) {
  // A recording can fill all three minutes. Only add room around it when that fits.
  const room = clips?.[0]?.joined ? LIMIT - clips.reduce((sum, clip) => sum + clip.audio.duration, 0) : LEAD;
  let start = 0;
  const scenes = lines.map((line, i) => {
    const texts = split(line);
    const clip = clips?.[i];
    const lead = clip?.joined ? (i ? 0 : Math.max(0, Math.min(LEAD, room))) : LEAD;
    const later = (part) => ({ ...part, start: part.start + lead, end: part.end + lead });
    const words = (clip ? follow(texts, clip) : guess(texts)).map(later);
    const end = words.at(-1).end;
    let dur = clip ? Math.max(VOICE_SHORTEST, end + VOICE_TAIL) : Math.max(SHORTEST, end + TAIL);
    if (clip?.joined) dur = clips[i + 1] ? end : Math.min(dur, LIMIT - start);
    if (Math.abs(start + dur - LIMIT) < EPSILON) dur = LIMIT - start;
    const scene = { start, dur, words, speakAt: start + lead };
    if (clip?.mouth?.length) scene.mouth = clip.mouth.map(later);
    start += dur;
    return scene;
  });
  return { duration: start, scenes };
}

// How many whole scenes fit in the time. There is always at least one.
export function trimToLimit({ scenes, seconds }) {
  let total = 0;
  const over = scenes.findIndex((s) => (total += s.dur) > seconds + EPSILON);
  const keep = over < 0 ? scenes.length : Math.max(1, over);
  return { keep, dropped: scenes.length - keep };
}
