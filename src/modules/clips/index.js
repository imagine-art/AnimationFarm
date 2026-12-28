// Job: video clips for the scenes: short AI clips made by ImagineArt with the person's own key, or the person's own clip.
// price      In: { seconds: [4, 3, ...] }                          Out: { credits, dollars }   free to ask, no key needed
// planClips  In: shots   Out: unique requests and their existing job IDs
// makeClips  In: { shots, plan, key, onProgress(0..1), signal }   Out: [Blob]   this can spend credits
// planShots  In: { lines, title, style }   Out: shots. See shots.js
// openFilm   In: [Blob]   Out: { frame(shot, t) => Promise<picture>, fork(), close() }
// addOwnClip, ownClip, isClipName   the person's own clip for a scene. See own.js
// clipFrames  In: [{ scene, name, at, still }], readers   Out: Map(scene => picture), or undefined when there are none
// clipReaders Out: { of(name), close() }, for a storyboard that must not move the preview's place in a clip
// It uses ImagineArt's official SDK. The key is passed in for each call and is never kept or written anywhere.
import { lengthOf } from './shots.js';
export { planShots } from './shots.js';
import { ownClip } from './own.js';
export { addOwnClip, isClipName, ownClip } from './own.js';

const MODEL = 'minimax-h3-turbo';
const SIZE = '768P';
const DOLLARS = 0.003; // for one credit, from the SDK's README

export async function price({ seconds, signal }) {
  if (!seconds.length) return { credits: 0, dollars: 0 };
  const answer = await fetch('https://api.imagine.art/v1/cost', { signal });
  if (!answer.ok) throw new Error('ImagineArt did not give a price');
  const table = (await answer.json()).data['video/generate'][MODEL];
  const each = table.base * table.factors.resolution.values[SIZE];
  const credits = seconds.reduce((sum, s) => sum + each * lengthOf(s), 0);
  if (!Number.isFinite(credits) || credits <= 0) throw new Error('Invalid price');
  return { credits, dollars: credits * DOLLARS };
}

const downloaded = new Map();
const SLOT = 'animationfarm.clip.';
const REFUSED = new Set([400, 401, 402, 403, 404, 410, 422, 429]);
const nameOf = ({ prompt, seconds }) => `${lengthOf(seconds)}/${prompt}`;

// Stores job IDs until the tab closes. An empty value means a submit was sent but has no confirmed outcome yet.
function jobAt(slot) {
  let id;
  try {
    id = sessionStorage.getItem(slot);
  } catch {
    throw new FilmError('FILM_STORAGE');
  }
  if (id === '') throw new FilmError('FILM_UNCERTAIN');
  return id;
}
function keepJob(slot, id) {
  try {
    if (id === null) sessionStorage.removeItem(slot);
    else sessionStorage.setItem(slot, id);
  } catch {
    throw new FilmError('FILM_STORAGE');
  }
}

export async function planClips(shots) {
  const unique = new Map(shots.map((shot) => [nameOf(shot), shot]));
  return Promise.all(
    [...unique].map(async ([name, { prompt, seconds }]) => {
      const request = {
        model: MODEL,
        input: { prompt, duration: lengthOf(seconds), resolution: SIZE, aspect_ratio: '9:16', generate_audio: false },
      };
      const bytes = new TextEncoder().encode(JSON.stringify(request));
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const slot = SLOT + btoa(String.fromCharCode(...new Uint8Array(digest)));
      return { name, request, slot, job: jobAt(slot) };
    }),
  );
}

export async function filmPrice(shots, signal) {
  const plan = await planClips(shots);
  const seconds = plan.filter(({ job }) => job === null).map(({ request }) => request.input.duration);
  return { ...(await price({ seconds, signal })), plan };
}
export const makeFilm = async (shots, options) => ({
  shots,
  ...(await openFilm(await makeClips({ ...options, shots }))),
});

// Our own error with a short code. ImagineArt's error is left behind, because it can hold the request and the key.
const CODES = { 401: 'KEY_REFUSED', 403: 'KEY_REFUSED', 402: 'NO_CREDITS' };
class FilmError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function submit(imagine, { request, slot }, signal) {
  signal?.throwIfAborted();
  keepJob(slot, '');
  let job;
  try {
    job = await imagine.video.generate(request, { signal, wait: false });
  } catch (error) {
    // A refusal is safe to quote again. A lost response may already have cost credits.
    if (!REFUSED.has(error?.status)) throw new FilmError('FILM_UNCERTAIN');
    keepJob(slot, null);
    throw error;
  }
  if (typeof job?.id !== 'string' || !job.id) throw new FilmError('FILM_UNCERTAIN');
  keepJob(slot, job.id);
  return job.id;
}

export async function makeClips({ shots, plan, key, onProgress = () => {}, signal }) {
  signal?.throwIfAborted();
  const { Imagine, GenerationFailedError } = await import('@imagineartofficial/sdk');
  const imagine = new Imagine({ apiKey: key });
  const ready = new Map();
  let done = 0;
  const one = async (clip) => {
    const current = jobAt(clip.slot);
    // A job that disappeared since the quote needs a new confirmation before it can be replaced.
    if (!current && clip.job) throw new FilmError('FILM_FAILED');
    const id = current ?? (await submit(imagine, clip, signal));
    let blob = downloaded.get(id);
    if (!blob) {
      try {
        const result = await imagine.generations.wait(id, { signal, pollIntervalMs: 5000 });
        const url = result.videos?.[0]?.url;
        if (!url) throw new Error('Missing video');
        const response = await fetch(url, { signal, credentials: 'omit' });
        if (!response.ok) throw new Error('Download failed');
        blob = await response.blob();
        if (!blob.size) throw new Error('Empty video');
        downloaded.set(id, blob);
      } catch (error) {
        if (error instanceof GenerationFailedError && jobAt(clip.slot) === id) keepJob(clip.slot, null);
        if (error?.status === 404) throw new FilmError('FILM_NOT_FOUND');
        throw error;
      }
    }
    ready.set(clip.name, blob);
    done += shots.filter((s) => nameOf(s) === clip.name).length;
    onProgress(done / shots.length);
  };
  async function batch(clips) {
    const queue = clips.values();
    let failure;
    const work = async () => {
      for (const clip of queue) {
        if (failure || signal?.aborted) return;
        try {
          await one(clip);
        } catch (error) {
          failure ??= error instanceof FilmError ? error : new FilmError(CODES[error?.status] ?? 'FILM_FAILED');
        }
      }
    };
    await Promise.all([work(), work(), work()]);
    signal?.throwIfAborted();
    if (failure) throw failure;
  }
  // Check saved jobs with the supplied key before spending credits on any missing shots.
  await batch(plan.filter((clip) => clip.job));
  await batch(plan.filter((clip) => !clip.job));
  return shots.map((shot) => ready.get(nameOf(shot)));
}

// Reads exact frames out of the clips with Mediabunny (MPL-2.0). A shot that ends early holds its last frame.
export async function openFilm(blobs, forSheet = false) {
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny');
  const reels = await Promise.all(
    blobs.map(async (blob) => {
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) });
      const track = await input.getPrimaryVideoTrack();
      const from = await track.getFirstTimestamp();
      const to = await track.computeDuration();
      const sink = new CanvasSink(track, { width: 1080, height: 1920, fit: 'cover', poolSize: 2 });
      return { input, sink, from, to };
    }),
  );
  return {
    // A storyboard can seek independently while the preview is playing. Reuse the local bytes only.
    fork: () => openFilm(blobs, true),
    async frame(shot, t) {
      const r = reels[shot];
      const at = Math.min(r.from + t, r.to - 0.05);
      const picture = (await r.sink.getCanvas(at))?.canvas;
      if (!picture && forSheet) throw new Error('Could not read the scene’s video.');
      return picture;
    },
    close: () => reels.forEach((r) => r.input.dispose()),
  };
}

// ---------- the person's own clips ----------
export function clipReaders() {
  const open = new Map();
  return {
    of(name) {
      if (!open.has(name)) open.set(name, openFilm([ownClip(name).blob]));
      return open.get(name);
    },
    close: () =>
      open.forEach((reader) =>
        reader.then(
          (r) => r.close(),
          () => {},
        ),
      ),
  };
}
const shared = clipReaders(); // the preview and the saved video read the clips in order, so they share
const stills = new Map(); // clip name => { at, copy }: the last frame that a transition leaves from

// A still is kept, because the transition needs it on every frame while the next scene's clip moves on.
// Only the latest one of each clip is kept: a frame of the full size takes about 8 MB.
export async function clipFrames(needs, readers = shared) {
  const shots = new Map();
  for (const { scene, name, at, still } of needs) {
    if (!ownClip(name)) continue;
    if (still && stills.get(name)?.at === at) {
      shots.set(scene, stills.get(name).copy);
      continue;
    }
    const frame = await (await readers.of(name)).frame(0, at);
    if (still && frame) {
      const copy = stills.get(name)?.copy ?? new OffscreenCanvas(frame.width, frame.height);
      copy.getContext('2d').drawImage(frame, 0, 0);
      stills.set(name, { at, copy });
    }
    shots.set(scene, still ? stills.get(name)?.copy : frame);
  }
  return shots.size ? shots : undefined;
}
