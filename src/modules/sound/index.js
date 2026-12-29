// Job: make the sound of the reel.
// makeMusic  In: { seconds, look, mood, track }   Out: AudioBuffer, or null for no music.
//            track is the person's own music for the mood 'own'. See own-music.js
// mix        In: { seconds, music, voice: [{ at, audio }], effects: [{ at, kind }], levels }   Out: AudioBuffer at -14 LUFS
//            levels: { music, effects }, each a name from LEVEL. It is 'normal' when left out
// Both are stereo, 48 kHz. Same input, same sound.
import { master } from './limiter.js';
import { playFor } from './own-music.js';
export { openOwnMusic } from './own-music.js';

const LEVEL = { off: 0, quiet: 0.5, normal: 1, loud: 2 }; // 6 dB down or up. The voice always stays as it is
const times = (name) => LEVEL[name] ?? 1;

// Short paper and pop sounds from eydrenn/collage-motion (MIT).
const files = import.meta.glob('../../../vendor/collage-motion/kit/sounds/*.wav', {
  query: '?url',
  import: 'default',
  eager: true,
});
const effects = new Map();
const effect = (kind) => {
  if (!effects.has(kind)) {
    const url = files[`../../../vendor/collage-motion/kit/sounds/${kind}.wav`];
    const decode = async () => {
      const bytes = await (await fetch(url)).arrayBuffer();
      return new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes);
    };
    effects.set(kind, url ? decode().catch(() => null) : Promise.resolve(null)); // a missing sound never stops a reel
  }
  return effects.get(kind);
};

export async function mix({ seconds, music, voice = [], effects: list = [], levels = {} }) {
  const rate = 48000;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const add = (audio, at, volume) => {
    if (!audio || at >= seconds) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = audio;
    gain.gain.value = volume;
    source.connect(gain).connect(ctx.destination);
    source.start(Math.max(0, at));
  };
  add(music, 0, (voice.length ? 0.3 : 0.9) * times(levels.music));
  for (const { at, audio } of voice) add(audio, at, 1);
  const sounds = await Promise.all(list.map((e) => effect(e.kind)));
  list.forEach((e, i) => add(sounds[i], e.at, (voice.length ? 0.3 : 0.4) * times(levels.effects)));
  const out = await ctx.startRendering();
  master(
    [0, 1].map((c) => out.getChannelData(c)),
    rate,
  );
  return out;
}

export async function makeMusic({ seconds, look, mood = 'auto', track }) {
  if (mood === 'none') return null;
  if (mood === 'own' && track) return playFor(track, seconds);
  if (mood === 'own') mood = 'auto';
  if (mood === 'auto') mood = look === 'pixel' ? 'quest' : 'curious';
  const rate = 48000;
  const M = {
    curious: [96, [0, 5, 3, 4], 'triangle'],
    calm: [76, [0, 3, 5, 4], 'sine'],
    quest: [118, [0, 5, 6, 4], 'square'],
  }[mood];
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate),
    beat = 60 / M[0] / 2,
    scale = [0, 2, 4, 5, 7, 9, 11],
    hz = (d) => 220 * 2 ** ((3 + scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7)) / 12);
  const out = ctx.createGain();
  out.gain.value = 0.5;
  out.gain.setValueAtTime(0.5, Math.max(0, seconds - 1.2));
  out.gain.linearRampToValueAtTime(0, seconds);
  out.connect(ctx.destination);
  const note = (t, f, d, v, type) => {
    if (t >= seconds) return;
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + d);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + d);
  };
  let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0, t = 0; t < seconds; i++, t += beat) {
    const root = M[1][Math.floor(i / 8) % 4];
    if (i % 8 === 0) note(t, hz(root - 7), 1.6, 0.22, 'sine');
    if (i % 4 === 2) note(t, hz(root + 2), 0.5, 0.07, M[2]);
    if (rnd() < 0.62)
      note(t, hz(root + [0, 2, 4, 7][Math.floor(rnd() * 4)]), 0.42, M[2] === 'square' ? 0.05 : 0.13, M[2]);
  }
  return ctx.startRendering();
}
