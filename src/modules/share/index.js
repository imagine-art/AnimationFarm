// Job: turn a reel into a link and back.
// In:  { script, look, swaps: [[scene, slot, picture], ...], part, mood, captions, endLine, start }. A null in slot 1 removes
//      the second picture. captions is false for off or holds changes from the look, such as { size: 'large' }.
//      endLine is false when the closing line is off. part is [2, 3] when the reel says that it is part 2 of 3.
// Out: '#r=...', the part of an address that browsers never send to a server. With start it is '#m=...', which opens the
//      editor with the script and the look filled in, instead of playing the reel
// The link holds { v: 1, t: script, l: look, s: swaps, m: mood, c: captions } as JSON, squeezed with deflate-raw and
// written as base64url. For captions off, h: true replaces c so older editors can still play the reel. e: false leaves out
// the closing line. p: 2 marks swaps counted using the new sentence cuts. Older links use the original cuts.
// n: [2, 3] holds the part. Older editors play the reel without that line.
// A missing m matches the music to the look. With neither c nor h the captions follow the look too.
// Anyone can write a link, so fromLink trusts nothing and answers null for anything it does not expect.
const PLAY = '#r=';
const MAKE = '#m=';
const LONGEST = 20_000; // characters after unpacking
const NAME = /^[a-z0-9-]{1,60}$/;
const MOST_SCENES = 40;
const SLOTS = 2;
const MOST_PARTS = 999;
const MOODS = ['auto', 'curious', 'calm', 'quest', 'none'];

export async function toLink({ script, look, swaps, cuts, part, mood, captions, endLine, start }) {
  const music = mood === 'auto' ? undefined : mood;
  const style = captions === false ? { h: true } : { c: captions };
  const text = JSON.stringify({
    v: 1,
    t: script,
    l: look,
    s: swaps,
    p: cuts,
    n: part,
    m: music,
    ...style,
    e: endLine === false ? false : undefined,
  });
  const packed = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(packed).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return (start ? MAKE : PLAY) + btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export async function fromLink(hash) {
  if (!/^#[rm]=[A-Za-z0-9_-]+$/.test(hash) || hash.length > 4 * LONGEST + PLAY.length) return null;
  try {
    const binary = atob(hash.slice(PLAY.length).replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const reel = check(JSON.parse(await unpack(bytes)));
    if (!reel) return null;
    // Some decoders silently ignore extra bytes. A complete stream must need its final byte.
    const extra = await unpack(bytes.subarray(0, -1)).then(
      () => true,
      () => false,
    );
    return extra ? null : reel;
  } catch {
    return null;
  }
}

// Stops as soon as the text is too long, so a tiny link cannot fill the memory.
async function unpack(bytes) {
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .pipeThrough(new TextDecoderStream('utf-8', { fatal: true }))
    .getReader();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += value;
    if (text.length > LONGEST) {
      reader.cancel().catch(() => {});
      throw new Error('too long');
    }
  }
}

function check({ v, t: script, l: look, s: swaps, p: cuts, n: part, m: mood, c: captions, h: hidden, e: endLine }) {
  const whole = (n, below) => Number.isInteger(n) && n >= 0 && n < below;
  const name = (text) => typeof text === 'string' && NAME.test(text);
  const swap = (s) =>
    Array.isArray(s) &&
    s.length === 3 &&
    whole(s[0], MOST_SCENES) &&
    whole(s[1], SLOTS) &&
    (name(s[2]) || (s[1] === 1 && s[2] === null));
  const isPart = (p) =>
    Array.isArray(p) && p.length === 2 && whole(p[0], p[1] + 1) && p[0] > 0 && whole(p[1], MOST_PARTS + 1) && p[1] > 1;
  const choices = (c) =>
    c?.constructor === Object && Object.keys(c).length <= 6 && Object.entries(c).flat().every(name);
  const good =
    v === 1 &&
    (cuts === undefined || cuts === 2) &&
    (part === undefined || isPart(part)) &&
    typeof script === 'string' &&
    script.trim() !== '' &&
    name(look) &&
    (mood === undefined || MOODS.includes(mood)) &&
    (captions === undefined || choices(captions)) &&
    (hidden === undefined || (hidden === true && captions === undefined)) &&
    (endLine === undefined || endLine === false) &&
    Array.isArray(swaps) &&
    swaps.length <= MOST_SCENES * SLOTS &&
    swaps.every(swap);
  if (!good) return null;
  if (hidden) captions = false;
  return {
    script,
    look,
    swaps,
    ...(cuts && { cuts }),
    ...(part && { part }),
    ...(mood && { mood }),
    ...(captions !== undefined && { captions }),
    ...(endLine === false && { endLine }),
  };
}
