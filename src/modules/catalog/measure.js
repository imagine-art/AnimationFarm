// measure.js — turn one sample into numbers.
// A station with one job: sample in, fingerprint out. It never imports another station
// (docs/architecture.md, rule 1), and it decodes nothing here: the caller hands over the facts
// it already has from the file, so this stays testable without ffmpeg.
//
// Facts in:  { width, height, fps, seconds, bitrate, shots?, loudness? }
// Facts out: { id, creator, space, vector, counted, guessed }

export const SPACE = 'measure@1.0.0';

const positive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const clamp01 = (value) => Math.min(1, Math.max(0, value));

// Every dimension is scaled to 0..1 so distances in `group` mean the same thing everywhere.
export const SCALES = {
  portrait: 1, // 9:16 or taller counts as portrait
  smooth: 60, // frames per second that reads as "smooth"
  length: 90, // seconds that reads as "long"
  bitrate: 8_000_000, // bits per second that reads as "rich"
  cutting: 40, // shots per minute that reads as "fast cutting"
};

export function vectorFrom(facts = {}) {
  const { width, height, fps, seconds, bitrate, shots } = facts;
  const portrait = positive(width) && positive(height) ? (height > width ? 1 : 0) : 0.5;
  const smooth = positive(fps) ? clamp01(fps / SCALES.smooth) : 0.5;
  const length = positive(seconds) ? clamp01(seconds / SCALES.length) : 0.5;
  const rich = positive(bitrate) ? clamp01(bitrate / SCALES.bitrate) : 0.5;
  const cutting = positive(shots) && positive(seconds) ? clamp01(shots / (seconds / 60) / SCALES.cutting) : 0.5;
  return [portrait, smooth, length, rich, cutting];
}

// Counted facts are kept as they are; `guessed` lists what had to be filled in.
export function measure(sample) {
  if (!sample || typeof sample !== 'object') throw new Error('measure needs a sample');
  const { id, creator, facts = {} } = sample;
  if (typeof id !== 'string' || !id) throw new Error('a sample needs an id');
  if (typeof creator !== 'string' || !creator) throw new Error(`${id} needs a creator`);

  const guessed = [];
  for (const field of ['width', 'height', 'fps', 'seconds', 'bitrate']) {
    if (!positive(facts[field])) guessed.push(field);
  }

  return {
    id,
    creator,
    space: SPACE,
    vector: vectorFrom(facts),
    counted: {
      width: positive(facts.width) ? facts.width : null,
      height: positive(facts.height) ? facts.height : null,
      fps: positive(facts.fps) ? facts.fps : null,
      seconds: positive(facts.seconds) ? facts.seconds : null,
      bitrate: positive(facts.bitrate) ? facts.bitrate : null,
      shots: positive(facts.shots) ? facts.shots : null,
    },
    guessed,
  };
}

// Ready for `group`: the fields it reads, nothing else.
export const fingerprintOf = (sample) => {
  const { id, creator, space, vector } = measure(sample);
  return { id, creator, space, vector };
};
