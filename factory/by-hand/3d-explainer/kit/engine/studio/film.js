// film.js: puts the shots of a project one after another, with cuts, captions and sound cues.
// A project is a folder with story.json (words and shots), timing.json (made by voice.py) and scene.js (what every shot shows).
import * as THREE from 'three';
import { ExplainerStage } from '/core/runtime/stage.js';
import { SoftRenderer } from './soft.js';
import { LOOKS } from './looks.js';
import { noCut } from './materials.js';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// Starts fast, overshoots once by about 10 %, settles. For things that pop in.
export const pop = (t, d = 0.4) => { const u = clamp(t / d); return u >= 1 ? 1 : 1 - Math.pow(1 - u, 3) * Math.cos(u * 7); };
// A hit at time 0 that shakes and dies out in about 0.4 s. For cameras and bodies.
export const kick = (t, speed = 52, fade = 9) => (t < 0 ? 0 : Math.exp(-t * fade) * Math.sin(t * speed));
// "“Für" and "für" are the same word, and so are "it’s" and "it's". Letters of every language count.
const bare = (w) => String(w).normalize('NFC').toLowerCase().replaceAll('’', "'").replace(/[^\p{L}\p{M}\p{N}'-]/gu, '').replace(/^'+|'+$/g, '');
const V = (a) => (a.isVector3 ? a : new THREE.Vector3(...a));

// Words into captions of two or three words. A comma or a full stop ends a caption.
export function captionsOf(words, most = 3, letters = 17) {
  const out = [];
  let now = [];
  const close = () => { if (now.length) out.push({ start: now[0].start, end: now.at(-1).end, text: now.map((w) => w.text).join(' '), words: now }); now = []; };
  for (const w of words) {
    if (now.length && (now.length >= most || now.map((x) => x.text).join(' ').length + w.text.length + 1 > letters)) close();
    now.push(w);
    if (/[.,!?;:]$/.test(w.text)) close();
  }
  close();
  // A caption stays until the next one starts, so the screen is never empty in the middle of a sentence.
  for (let i = 0; i < out.length - 1; i++) if (out[i + 1].start - out[i].end < 0.35) out[i].end = out[i + 1].start;
  return out;
}

// scenes(world) -> { [shot id]: { show, look, focus, enter, frame } }
export async function film({ story, timing, scenes, samples }) {
  const ask = new URLSearchParams(location.search);
  const shots = story.shots.map((s, i) => ({ ...s, ...timing.shots[i] }));
  // "mark": ["gold"] in a shot gives that word the second caption colour.
  const words = shots.flatMap((s) => s.words.map((w) => ({ ...w, mark: (s.mark ?? []).some((m) => bare(m) === bare(w.text)) })));
  const letters = { size: 84, at: 0.685, colour: '#ffffff', mark: '#ffd91f', edge: 16, ...story.captions };
  const stage = new ExplainerStage({ id: story.id, title: story.title, duration: timing.duration, fps: story.fps ?? 30, aspect: '9:16', captions: captionsOf(words, letters.most, letters.letters), events: [] });
  await document.fonts.load('800 80px Captions');
  const soft = new SoftRenderer({ width: stage.W, height: stage.H, samples: Number(ask.get('samples') ?? samples ?? 24) });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, stage.W / stage.H, 0.01, 240);
  const studios = {};
  const made = await scenes({ THREE, scene, camera, stage, story });
  const every = new Set(Object.values(made).flatMap((s) => s.show));
  for (const [id, s] of Object.entries(made)) if (s.show.some((o) => !o?.isObject3D)) throw new Error(`Shot "${id}": number ${s.show.findIndex((o) => !o?.isObject3D) + 1} in "show" is not a 3D object.`);
  for (const s of story.shots) if (!made[s.id]) throw new Error(`scene.js has no shot "${s.id}".`);
  for (const o of every) { if (o.parent) throw new Error('An object in "show" is a part of another object. List the whole object, or keep the part outside it.'); scene.add(o); o.visible = false; }

  let last = null;
  function put(shot, t) {
    const s = made[shot.id];
    const d = shot.end - shot.start;
    if (last !== shot) {
      for (const o of every) o.visible = s.show.includes(o);
      noCut();
      s.enter?.();
      last = shot;
    }
    const local = clamp(t - shot.start, 0, d);
    // at('word') is the second in this shot when that word is spoken. Movements start on words, not on guesses.
    const at = (word, n = 0) => {
      const hit = shot.words.filter((w) => bare(w.text) === bare(word))[n];
      if (!hit) throw new Error(`Shot "${shot.id}" does not say "${word}".`);
      return hit.start - shot.start;
    };
    const c = s.frame({ t: local, d, u: local / d, at });
    camera.fov = c.fov ?? 30;
    camera.position.copy(V(c.from));
    camera.up.set(...(c.up ?? [Math.sin(c.roll ?? 0), Math.cos(c.roll ?? 0), 0]));
    camera.lookAt(V(c.to));
    if (c.shake) {
      const k = c.shake * camera.position.distanceTo(V(c.to));
      camera.position.x += k * Math.sin(local * 71);
      camera.position.y += k * Math.sin(local * 83 + 1);
    }
    camera.updateMatrixWorld();
    scene.updateMatrixWorld(true);
    return c;
  }

  stage.renderCallback = null;
  const paint = (t) => {
    const shot = shots.find((s) => t < s.end - 1e-4) ?? shots.at(-1);
    const c = put(shot, t);
    const name = made[shot.id].look ?? story.look ?? 'bright-room';
    const look = { ...LOOKS[name], ...made[shot.id].grade };
    scene.environment = studios[name] ??= soft.studio(look);
    soft.place(V(c.light ?? c.to), c.size ?? 1);
    // The shutter is open for half a frame. It never looks across a cut.
    const open = 0.5 / stage.meta.fps;
    const picture = soft.draw(scene, camera, look, {
      lens: { focus: c.focus ?? camera.position.distanceTo(V(c.to)), blur: c.blur ?? 0.004 },
      tilt: c.tilt ?? null, // { blur: pixels, at: height of the sharp band from below, 0..1, band: half its size }
      move: made[shot.id].still ? null : (s) => put(shot, Math.min(t + (s - 0.5) * open, shot.end - 1e-3)),
    });
    const x = stage.ctx;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.drawImage(picture, 0, 0, stage.W, stage.H);
    stage.frameTexts = [];
    c.over?.(x, { project: (p) => { const v = V(p).clone().project(camera); return [(v.x * 0.5 + 0.5) * stage.W, (0.5 - v.y * 0.5) * stage.H]; }, stage });
    if (c.flash) { x.fillStyle = `rgba(255,255,255,${c.flash})`; x.fillRect(0, 0, stage.W, stage.H); }
    caption(stage, t, letters);
    return t;
  };
  window.seekTo = (t) => { stage.currentTime = t; paint(t); };
  stage.seekTo = window.render = window.seekTo;
  window.SHOTS = shots.map(({ id, start, end }) => ({ id, start, end }));
  window.seekTo(0);
  window.READY = true;
}

// Two or three words, white and heavy with a black edge, two thirds down. They jump in on the first word.
function caption(stage, t, look) {
  const c = stage.meta.captions.find((k) => t >= k.start - 0.02 && t < k.end);
  if (!c) return;
  const x = stage.ctx, k = 0.86 + 0.14 * pop(t - c.start + 0.03, 0.18), family = 'Captions, Montserrat, Arial Black, sans-serif';
  const words = c.words.map((w, i) => ({ mark: w.mark, text: (i === c.words.length - 1 ? w.text.replace(/[.,;:]$/, '') : w.text) }));
  x.save();
  x.translate(stage.W / 2, stage.H * look.at);
  x.font = `800 ${look.size}px ${family}`;
  const gap = look.size * 0.27, wide = words.map((w) => x.measureText(w.text).width), all = wide.reduce((a, b) => a + b, gap * (words.length - 1));
  const s = k * Math.min(1, (stage.W * 0.86) / all);
  x.scale(s, s);
  x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 18; x.shadowOffsetY = 6;
  let left = -all / 2;
  words.forEach((w, i) => { stage.drawText(w.text, left, 0, { size: look.size, weight: 800, family, align: 'left', baseline: 'middle', color: w.mark ? look.mark : look.colour, strokeColor: '#000', strokeWidth: look.edge, role: 'caption' }); left += wide[i] + gap; });
  x.restore();
}
