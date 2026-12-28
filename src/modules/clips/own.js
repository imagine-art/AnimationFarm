// The person's own video clip, which plays in one scene in place of the drawing. It stays in this tab and is never sent anywhere.
// addOwnClip  In: File   Out: its name, such as 'clip-1'. Fails with CLIP_TOO_BIG, CLIP_TOO_LONG or CLIP_UNREADABLE
// ownClip     In: that name   Out: { blob, seconds, title, poster }, or undefined
//   poster: the first frame, cut to the tall frame like the reel, small enough for a button.
// The reel only plays the start of a clip, for as long as the scene lasts, and never its sound.

const BIGGEST = 200 * 1024 * 1024; // bytes. The whole file stays in memory while the tab is open
const LONGEST = 5 * 60; // seconds. A scene lasts a few seconds, so a longer file is rarely the one that was meant
const POSTER = { width: 108, height: 192 };
const PREFIX = 'clip-';

const own = new Map();
const fail = (code) => Object.assign(new Error(code), { code });

export const ownClip = (name) => own.get(name);
export const isClipName = (name) => typeof name === 'string' && name.startsWith(PREFIX);

export async function addOwnClip(file) {
  if (file.size > BIGGEST) throw fail('CLIP_TOO_BIG');
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny');
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw fail('CLIP_UNREADABLE');
    const from = await track.getFirstTimestampOrNull();
    const to = await track.computeDurationOrNull();
    if (from === null || to === null || !(to > from)) throw fail('CLIP_UNREADABLE');
    if (to - from > LONGEST) throw fail('CLIP_TOO_LONG');
    // Decoding the first frame also refuses a file whose header looks right but whose pictures can't be read.
    const sink = new CanvasSink(track, { ...POSTER, fit: 'cover', poolSize: 1 });
    const first = (await sink.getCanvas(from))?.canvas;
    if (!first) throw fail('CLIP_UNREADABLE');
    const poster = new OffscreenCanvas(POSTER.width, POSTER.height);
    poster.getContext('2d').drawImage(first, 0, 0);
    const name = `${PREFIX}${own.size + 1}`;
    own.set(name, { blob: file, seconds: to - from, title: file.name, poster });
    return name;
  } catch (error) {
    throw String(error?.code).startsWith('CLIP_') ? error : fail('CLIP_UNREADABLE');
  } finally {
    input.dispose();
  }
}
