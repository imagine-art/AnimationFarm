// A length-prefixed JSON header followed by local PNGs and 48 kHz floating-point audio planes.
// Only editor choices are serialized. Never copy account settings, payment IDs or the whole session.
const limit = 160 * 1024 * 1024;
function check(ok) {
  if (!ok) throw new Error('Invalid or oversized reel project');
}

export async function packProject(
  { script, look, mood, captions, endLine, voice, scenes },
  pictures,
  narration,
  music,
) {
  const parts = [];
  const images = [];
  for (const [id, picture] of pictures) {
    const png = await picture.image.convertToBlob({ type: 'image/png' });
    images.push({ id, name: picture.title, size: png.size });
    parts.push(png);
  }
  function planes(track) {
    if (!track) return null;
    const { audio, name } = track;
    check(audio.sampleRate === 48000);
    for (let c = 0; c < audio.numberOfChannels; c++) parts.push(audio.getChannelData(c));
    return { name, channels: audio.numberOfChannels, length: audio.length };
  }
  const header = new TextEncoder().encode(
    JSON.stringify({
      format: 'AnimationFarm/1',
      script,
      look,
      mood,
      captions,
      endLine,
      voice,
      scenes,
      images,
      narration: planes(narration),
      music: planes(music),
    }),
  );
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, header.length);
  const file = new Blob([size, header, ...parts], { type: 'application/octet-stream' });
  check(file.size <= limit);
  return file;
}

export async function unpackProject(file, known) {
  check(file.size >= 4 && file.size <= limit);
  let offset = 0;
  function take(n) {
    check(Number.isSafeInteger(n) && n > 0 && offset + n <= file.size);
    offset += n;
    return file.slice(offset - n, offset);
  }
  const length = new DataView(await take(4).arrayBuffer()).getUint32(0);
  check(length <= 512 * 1024);
  const work = JSON.parse(await take(length).text());
  check(
    work?.format === 'AnimationFarm/1' &&
      typeof work.script === 'string' &&
      work.script.trim() &&
      work.script.length <= 20000,
  );
  check(
    Array.isArray(work.images) &&
      work.images.length <= 80 &&
      Array.isArray(work.scenes) &&
      work.scenes.length > 0 &&
      work.scenes.length <= 40,
  );
  const images = new Map();
  for (const { id, name, size } of work.images) {
    check(/^own-\d+$/.test(id) && typeof name === 'string' && !images.has(id) && size <= 4 * 1024 * 1024);
    const blob = take(size);
    const bytes = new DataView(await blob.slice(0, 24).arrayBuffer());
    check(bytes.getUint32(0) === 0x89504e47 && bytes.getUint32(16) <= 768 && bytes.getUint32(20) <= 768);
    images.set(id, new File([blob], name, { type: 'image/png' }));
  }
  for (const { line, icons } of work.scenes) {
    check(typeof line === 'string' && Array.isArray(icons) && icons.length <= 2);
    for (const icon of icons) check(typeof icon === 'string' && (known(icon) || images.has(icon)));
  }
  async function read(track, channels) {
    if (!track) return null;
    check(
      track.channels === channels &&
        typeof track.name === 'string' &&
        Number.isInteger(track.length) &&
        track.length > 0 &&
        track.length <= 48000 * 180,
    );
    const audio = new AudioBuffer({ numberOfChannels: channels, length: track.length, sampleRate: 48000 });
    for (let c = 0; c < channels; c++) {
      const data = new Float32Array(await take(track.length * 4).arrayBuffer());
      check(data.every(Number.isFinite));
      audio.copyToChannel(data, c);
    }
    return { audio, name: track.name };
  }
  const narration = await read(work.narration, 1);
  const music = await read(work.music, 2);
  check(
    offset === file.size && (work.mood === 'own') === Boolean(music) && (work.voice === 'own') === Boolean(narration),
  );
  return { work, images, narration, music };
}
