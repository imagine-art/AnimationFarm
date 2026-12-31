// Checks a storyboard that came from outside, such as a link or an AI. Unknown fields are dropped.
const PLACES = ['outside', 'room', 'night', 'city'];
const POSES = ['stand', 'think', 'point', 'present', 'celebrate', 'shrug', 'tired', 'push', 'walk'];
const EMOTIONS = ['neutral', 'happy', 'sad', 'surprised', 'angry'];
const ACTOR_SPOTS = ['left', 'center', 'right'];
const PICTURE_SPOTS = ['left', 'center', 'right', 'top', 'ground'];
const SIZES = ['s', 'm', 'l'];
const MOTIONS = ['pop', 'drop', 'float', 'slide', 'draw', 'shake', 'grow'];
export const LIMITS = { scenes: 40, pictures: 2, speakers: 2, seconds: 180, letters: 4000 };
const NEAR = 0.001; // adding up many times leaves tiny differences

class Refused extends Error {}
const need = (ok, reason) => {
  if (!ok) throw new Refused(reason);
};
const object = (value, name) => {
  need(value !== null && typeof value === 'object' && !Array.isArray(value), `${name} is not an object`);
  return value;
};
const list = (value, least, most, name) => {
  need(Array.isArray(value), `${name} is not a list`);
  need(value.length >= least && value.length <= most, `${name} has ${value.length} items`);
  return value;
};
const text = (value, name) => {
  need(typeof value === 'string' && value.trim() !== '', `${name} is not text`);
  return value;
};
const oneOf = (value, allowed, name) => {
  need(allowed.includes(value), `${name} is not one of ${allowed.join(', ')}`);
  return value;
};
const seconds = (value, name) => {
  need(Number.isFinite(value) && value >= 0, `${name} is not a time`);
  return value;
};

export function checkBoard(value) {
  try {
    return { ok: true, board: readBoard(value) };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, reason: error.message };
    throw error;
  }
}

function readBoard(value) {
  const { version, title, speakers, duration, scenes } = object(value, 'the storyboard');
  need(version === 1, 'the version is not 1');
  const board = {
    version,
    title: text(title, 'the title'),
    ...(speakers !== undefined && {
      speakers: list(speakers, LIMITS.speakers, LIMITS.speakers, 'speakers').map((name) => text(name, 'a speaker')),
    }),
    scenes: list(scenes, 1, LIMITS.scenes, 'scenes').map((s, i) => readScene(s, `scene ${i + 1}`)),
    duration: seconds(duration, 'the duration'),
  };
  need(duration > 0 && duration <= LIMITS.seconds + NEAR, `the storyboard lasts ${duration} seconds`);
  for (const [i, { speaker }] of board.scenes.entries())
    need((speaker === undefined) === (speakers === undefined), `scene ${i + 1}: nobody or somebody unknown speaks`);
  const letters = board.scenes.reduce((n, s) => n + s.line.length, 0);
  need(letters <= LIMITS.letters, `the script has ${letters} characters`);
  for (const [i, s] of board.scenes.entries())
    need(s.start + s.dur <= duration + NEAR, `scene ${i + 1} is past the end`);
  return board;
}

function readScene(value, name) {
  const { line, speaker, setting, actors, props, words, start, dur, speakAt } = object(value, name);
  const scene = {
    line: text(line, `${name}: the line`),
    setting: oneOf(setting, PLACES, `${name}: the place`),
    actors: list(actors, 1, 1, `${name}: actors`).map((a) => {
      const { id, pose, emotion, at } = object(a, `${name}: the actor`);
      return {
        id: text(id, `${name}: the actor's name`),
        pose: oneOf(pose, POSES, `${name}: the pose`),
        emotion: oneOf(emotion, EMOTIONS, `${name}: the emotion`),
        at: oneOf(at, ACTOR_SPOTS, `${name}: the actor's spot`),
      };
    }),
    props: list(props, 0, LIMITS.pictures, `${name}: pictures`).map((p) => {
      const { icon, at, size, motion } = object(p, `${name}: the picture`);
      need(typeof icon === 'string' && /^[a-z0-9-]{1,60}$/.test(icon), `${name}: the picture has an odd name`);
      if (p.word !== undefined)
        need(Number.isInteger(p.word) && p.word >= 0 && p.word < words?.length, 'Invalid picture word');
      if (p.start !== undefined) need(seconds(p.start, 'picture start') < dur, 'Picture starts after the scene');
      return {
        ...(p.word === undefined ? {} : { word: p.word }),
        ...(p.start === undefined ? {} : { start: p.start }),
        icon,
        at: oneOf(at, PICTURE_SPOTS, `${name}: the picture's spot`),
        size: oneOf(size, SIZES, `${name}: the picture's size`),
        motion: oneOf(motion, MOTIONS, `${name}: the picture's motion`),
      };
    }),
    start: seconds(start, `${name}: the start`),
    dur: seconds(dur, `${name}: the length`),
    words: list(words, 1, LIMITS.letters, `${name}: words`).map((w) => ({
      text: text(object(w, `${name}: a word`).text, `${name}: a word`),
      start: seconds(w.start, `${name}: a word's start`),
      end: seconds(w.end, `${name}: a word's end`),
    })),
  };
  need(dur > 0, `${name} has no length`);
  if (speaker !== undefined) scene.speaker = oneOf(speaker, [0, 1], `${name}: the speaker`);
  if (speakAt !== undefined) scene.speakAt = seconds(speakAt, `${name}: the voice's start`);
  return scene;
}
