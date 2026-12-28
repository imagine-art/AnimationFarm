// Job: draw one frame of a timed storyboard in one of seven looks.
// In:  a canvas context, the storyboard, the look, the time in seconds
// Out: pixels on that canvas. The same input always gives the same frame.
import { colourOf } from './colours.js';
import { prepare as preparePaper, paperBg, paperProp, paperActor } from './paper.js';
import { cartoonBg, cartoonActor } from './cartoon.js';
import { chalkActor, chalkLayer, chalkPlace, toBoard, wipeFor, COLOURS as CHALKS } from './chalk.js';
import { back, clamp, easeOut, hash } from './maths.js';
import { ageOf, frameOf, sideOf, spotsOf } from './spots.js';
import { lerp, trace } from './pen.js';
import { figure } from './figure.js';
import { pixelBg, quantize } from './pixel.js';
import { captions as drawCaptions, fontOf } from './captions.js';
export { CAPTION_PRESETS, captionChanges, captionStyle } from './caption-style.js';
import { sceneAt } from './scene-at.js';
import { sketchBg, sketchProp } from './sketch.js';
import { mouthAt } from './speaking.js';
import { drawSticker } from './sticker.js';
import { LENGTH, transition } from './transitions.js';
export { sceneAt };
export const W = 1080,
  H = 1920,
  FPS = 30,
  GROUND = 1430;

// drawn: pictures draw themselves line by line, and captions have no outline. pen: the colour of those lines.
export const STYLES = {
  toy: { label: 'Toy', font: 'Gabarito', capSize: 88, step: 30, ink: '#1B1238', cap: '#FFFFFF', capHot: '#FFD84D' },
  film: {
    label: 'AI video',
    font: 'Gabarito',
    capSize: 88,
    step: 30,
    ink: '#0B0B0C',
    cap: '#FFFFFF',
    capHot: '#C9B3FF',
  },
  clay: { label: 'Clay', font: 'Gabarito', capSize: 88, step: 12, ink: '#3A1D14', cap: '#FFF8EC', capHot: '#FFB84D' },
  stickman: {
    label: 'Stickman',
    font: 'Patrick Hand',
    capSize: 92,
    step: 30,
    boil: 7,
    drawn: true,
    bg: '#FCF8ED',
    ink: '#191919',
    pen: '#191919',
    accent: '#CF3032',
    prop: ['#191919'],
    cap: '#191919',
    capHot: '#CF3032',
  },
  chalk: {
    label: 'Chalkboard',
    font: 'Patrick Hand',
    capSize: 92,
    step: 30,
    boil: 4,
    drawn: true,
    bg: '#28483C',
    ink: '#28483C',
    pen: '#F4F1E6',
    prop: CHALKS,
    cap: '#F4F1E6',
    capHot: '#FBE07A',
  },
  paper: {
    label: 'Paper cutout',
    font: 'Gabarito',
    capSize: 84,
    step: 12,
    boil: 0,
    bg: '#8FCBD6',
    ink: '#23306B',
    accent: '#EA6A3C',
    prop: ['#F4C542', '#EA6A3C', '#FFF6E3', '#4FA36B'],
    cap: '#FFF6E3',
    capHot: '#F4C542',
  },
  cartoon: {
    label: 'Cartoon street',
    font: 'Gabarito',
    capSize: 84,
    step: 24,
    boil: 0,
    bg: '#A8DCF2',
    ink: '#16151A',
    accent: '#E8654F',
    prop: ['#FFD84D', '#E8654F', '#7BD389', '#FFFFFF'],
    cap: '#FFFFFF',
    capHot: '#FFD84D',
  },
  pixel: {
    label: 'Pixel quest',
    font: 'Silkscreen',
    capSize: 70,
    step: 12,
    boil: 0,
    cell: 8,
    bg: '#92ACCA',
    ink: '#131630',
    accent: '#B82F46',
    prop: ['#FFDE65', '#80E5B6', '#FF936B', '#92ACCA'],
    cap: '#FFF7D9',
    capHot: '#FFDE65',
  },
};

// ---------- icons ----------
const ICONS = {};
// shapes: { coffee: ['M3 14c...', ...], 'own-1': { image, light } }. The second kind is the person's own picture.
export function loadShapes(shapes) {
  const NS = 'http://www.w3.org/2000/svg';
  for (const [n, paths] of Object.entries(shapes)) {
    if (ICONS[n]) continue;
    if (paths.image) {
      ICONS[n] = paths;
      continue;
    }
    const lines = [];
    for (const d of paths)
      for (const sub of splitSubpaths(d)) {
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('d', sub);
        const L = p.getTotalLength();
        if (!L) {
          lines.push({ pts: [[p.getPointAtLength(0).x, p.getPointAtLength(0).y]], len: 0.1, closed: false });
          continue;
        }
        const k = Math.max(2, Math.ceil(L / 0.7)),
          pts = [];
        for (let i = 0; i <= k; i++) {
          const q = p.getPointAtLength((L * i) / k);
          pts.push([q.x, q.y]);
        }
        const [a, b] = [pts[0], pts[pts.length - 1]];
        lines.push({ pts, len: L, closed: Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6 && L > 3 });
      }
    ICONS[n] = lines;
  }
}
function splitSubpaths(d) {
  // turn "m" starts into standalone absolute paths by measuring with the DOM
  const parts = d.match(/[Mm][^Mm]*/g) || [];
  let x = 0,
    y = 0;
  const out = [];
  for (const part of parts) {
    const m = part.match(/^([Mm])\s*(-?\d*\.?\d+)[\s,]*(-?\d*\.?\d+)([\s\S]*)$/);
    if (!m) continue;
    if (m[1] === 'M') {
      x = +m[2];
      y = +m[3];
    } else {
      x += +m[2];
      y += +m[3];
    }
    const rest = m[4].trim();
    const s = `M${x} ${y}` + (/^[-\d.]/.test(rest) ? (m[1] === 'M' ? 'L' : 'l') : '') + rest;
    out.push(s);
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', s);
    if (/[zZ]\s*$/.test(rest)) continue;
    const q = p.getPointAtLength(p.getTotalLength());
    x = q.x;
    y = q.y;
  }
  return out;
}

function prop(ctx, S, p, t, boil, idx) {
  // p: icon,x,y,size,motion,age
  const st = STYLES[S],
    lines = ICONS[p.icon];
  if (!lines) return;
  const col = colourOf(p.icon, st.prop[((idx + hash(p.icon.length + p.icon.charCodeAt(0)) * 7) | 0) % st.prop.length]);
  let sc = p.size / 24,
    y = p.y,
    x = p.x,
    rot = 0,
    reveal = 1;
  const k = clamp(p.age / 0.55);
  if (st.drawn || p.motion === 'draw') reveal = easeOut(p.age / 0.8);
  if (p.motion === 'drop') y -= (1 - back(k)) * 380;
  else if (p.motion === 'slide') x += Math.sign(x - 540) * (1 - easeOut(k)) * 600;
  else if (!st.drawn && p.motion !== 'draw') sc *= Math.max(0.001, back(k));
  if (p.motion === 'float') y += Math.sin(t * 2 + idx) * 18;
  else if (p.motion === 'shake') rot = Math.sin(t * 22) * 0.07;
  else if (p.motion === 'grow') sc *= 1 + 0.12 * easeOut(p.age / 3);
  else rot = Math.sin(t * 1.5 + idx) * 0.025;
  if (lines.image)
    return drawSticker(ctx, S, p.icon, lines, {
      x,
      y,
      size: sc * 24,
      turn: st.drawn ? rot + (boil - 2) * 0.004 : rot,
      shown: reveal,
    });
  if (S === 'paper' && paperProp(ctx, p, (sc * 24) / p.size, x, y, rot)) return;
  const map = (q) => {
    const a = (q[0] - 12) * sc,
      b = (q[1] - 12) * sc;
    return [x + a * Math.cos(rot) - b * Math.sin(rot), y + a * Math.sin(rot) + b * Math.cos(rot)];
  };
  const all = lines.map((l) => ({ ...l, m: l.pts.map(map) }));
  ctx.lineCap = ctx.lineJoin = 'round';
  if (st.drawn) {
    const colours = S === 'chalk' ? CHALKS : undefined;
    if (S === 'chalk') wipeFor(ctx, all);
    sketchProp(ctx, p.icon, lines, sc, x, y, rot, boil, clamp((p.age - 0.45) / 0.4), colours);
    const total = lines.reduce((a, l) => a + l.len, 0);
    let left = total * reveal;
    for (const [i, l] of all.entries()) {
      if (left <= 0) break;
      const n = Math.max(1, Math.round(l.m.length * clamp(left / l.len)));
      left -= l.len;
      trace(ctx, l.m.slice(0, n), 2, boil + i * 5);
      ctx.lineWidth = 12;
      ctx.strokeStyle = st.pen;
      if (n === 1) {
        ctx.lineTo(l.m[0][0] + 0.1, l.m[0][1]);
      }
      ctx.stroke();
    }
    return;
  }
  if (reveal < 1) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - sc * 15, y - sc * 15, sc * 30 * reveal, sc * 30);
    ctx.clip();
  }
  const P = S === 'paper',
    body = (w, c, fill) => {
      for (const l of all) {
        trace(ctx, l.m, 0, 0);
        if (l.m.length === 1) ctx.lineTo(l.m[0][0] + 0.1, l.m[0][1]);
        ctx.lineWidth = S === 'pixel' ? Math.max(1, Math.round(w / st.cell)) * st.cell : w;
        ctx.strokeStyle = ctx.fillStyle = c;
        if (fill && l.len > 5) ctx.fill();
        ctx.stroke();
      }
    };
  if (P) {
    ctx.shadowColor = 'rgba(20,25,60,.4)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 8;
    ctx.shadowOffsetY = 12;
  }
  body(sc * (P ? 5 : 5.4), P ? '#FFF6E3' : st.ink, true);
  if (P) {
    ctx.shadowColor = 'transparent';
  }
  body(sc * (P ? 3.9 : 3.4), col, true);
  body(sc * 1.25, P ? (col === '#FFF6E3' ? st.accent : st.ink) : st.ink, false);
  if (reveal < 1) ctx.restore();
}

function setting(ctx, S, sc, t, seed) {
  const { setting: name, props } = sc;
  if (S === 'paper') return paperBg(ctx, name, t, props);
  if (S === 'cartoon') return cartoonBg(ctx, name, t, props);
  if (S === 'stickman') return sketchBg(ctx, name, seed, GROUND, props);
  if (S === 'chalk') return chalkPlace(ctx, name, seed, GROUND, props);
  pixelBg(ctx, name, t, GROUND, STYLES.pixel, props);
}

// Two side pictures flank a character in the middle. A taller one stands beside the character.
const SIZE = { s: 180, m: 240, l: 320 };
const seat = (sc) => 510 + sideOf(sc.actors[0]?.at) * (sc.props.length ? 182 : 58);
let lowC, lowX;

function picture(ctx, board, S, tRaw, i, small, footage) {
  // The person's own clip plays in place of the whole drawing. Its frame is already cut to the tall frame.
  const shot = footage?.get(i);
  if (shot) return void ctx.drawImage(shot, 0, 0, W, H);
  const st = STYLES[S],
    sc = board.scenes[i],
    prev = board.scenes[i - 1];
  const t = Math.floor(tRaw * st.step + 1e-6) / st.step,
    local = Math.max(0, t - sc.start),
    boil = st.boil ? Math.floor(tRaw * st.boil) % 5 : 0;
  if (is3d(S)) {
    if (world) world.draw3d(ctx, board, i, S, t, ICONS, small ? Math.round(ctx.canvas.width / 4) : ctx.canvas.width);
    else blank(ctx);
    return;
  }
  let c = ctx;
  if (S === 'pixel') {
    if (!lowC) {
      lowC = new OffscreenCanvas(W / st.cell, H / st.cell);
      lowX = lowC.getContext('2d', { willReadFrequently: true });
    }
    c = lowX;
    c.setTransform(1 / st.cell, 0, 0, 1 / st.cell, 0, 0);
  }
  if (S === 'chalk') c = chalkLayer();
  // a slow camera move, a different one for each scene. The back moves less than the front.
  // On the chalkboard everything is on one flat board, so it moves as one.
  const go = clamp(local / sc.dur);
  const [zoom, pan] = [
    [1 + 0.07 * go, 0],
    [1.08 - 0.06 * go, 0],
    [1.06, 26 - 52 * go],
    [1.03 + 0.07 * go, -20 + 40 * go],
  ][i % 4];
  const lens = (amount, on = c) => {
    on.translate(540 + pan * amount, 1000);
    on.scale(1 + (zoom - 1) * amount, 1 + (zoom - 1) * amount);
    on.translate(-540, -1000);
  };
  c.save();
  lens(S === 'chalk' ? 1 : 0.6);
  setting(c, S, sc, t, boil);
  c.restore();
  c.save();
  lens(1);
  const spots = spotsOf(sc);
  const frame = frameOf(sc);
  const middle = sc.actors[0]?.at === 'center';
  sc.props.forEach((p, n) => {
    const age = ageOf(sc, n, local);
    if (age <= 0) return;
    const { side, level } = spots[n];
    const size = Math.min(SIZE[p.size] ?? SIZE.m, level === 'top' ? 198 : middle ? 212 : 320);
    const x = 510 + side * (middle ? 264 : 186);
    const y = level === 'ground' ? 1370 - size * 0.6 : level === 'top' ? 684 : 880;
    prop(c, S, { ...p, x, y, size, age }, t, boil, n);
  });
  for (const a of sc.actors) {
    const pa = prev?.actors[0];
    const was = pa?.pose ?? 'stand';
    const from = seat(prev ?? sc);
    const to = seat(sc);
    const moving = from !== to && local < 0.7;
    const x = lerp(from, to, clamp(local / 0.7));
    const side = moving ? Math.sign(to - from) : spots[0]?.side || -sideOf(a.at) || 1;
    const k = easeOut(local / 0.45);
    const talk = mouthAt(sc, t);
    // On a line without a picture the camera moves closer. Leave headroom for overhead pictures.
    const scale = frame === 'wide' ? 0.79 : !sc.props.length ? (frame === 'close' ? 1.29 : 1.17) : middle ? 0.88 : 1;
    c.save();
    c.translate(x, GROUND);
    c.scale(scale, scale);
    c.translate(-x, -GROUND);
    if (S === 'paper') {
      const hop = a.pose === 'celebrate' ? Math.abs(Math.sin(t * 5)) * 46 : 0;
      paperActor(c, moving ? { ...a, pose: 'walk' } : a, {
        title: board.title,
        x,
        ground: GROUND,
        t,
        from: was,
        k,
        hop,
        talk,
        side,
      });
    } else if (S === 'cartoon') {
      cartoonActor(c, a, { from, to, ground: GROUND, t, local, was, talk });
    } else {
      const actor = {
        x,
        ground: GROUND,
        pose: moving ? 'walk' : a.pose,
        emotion: a.emotion,
        from: was,
        k,
        side,
        up: spots[0]?.level === 'top',
        talk,
        t,
        boil,
      };
      if (S === 'chalk') chalkActor(c, actor);
      else figure(c, S, st, actor);
    }
    c.restore();
  }
  c.restore();
  if (S === 'chalk') toBoard(ctx, (on) => lens(1, on));
  if (S === 'pixel') {
    quantize(lowX);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lowC, 0, 0, W, H);
    ctx.restore();
  }
}

// ---------- 3D looks, loaded only when needed ----------
let world;
const is3d = (S) => S === 'toy' || S === 'clay';
const blank = (ctx) => {
  ctx.fillStyle = '#2A1270';
  ctx.fillRect(0, 0, W, H);
};
let has3d;
export function canDraw(S) {
  if (!is3d(S)) return true;
  has3d ??= Boolean(document.createElement('canvas').getContext('webgl2'));
  return has3d;
}

// Loads everything a storyboard needs. Without looks it loads the art for the flat ones.
export async function prepare(board, looks = []) {
  const solid = looks.filter((S) => is3d(S) && canDraw(S));
  if (solid.length) {
    try {
      const code = await import('./world3d.js');
      await Promise.all(solid.map((S) => code.load(S, board.title)));
      world = code;
    } catch (cause) {
      await preparePaper(board); // the fallback when 3D does not load
      throw Object.assign(new Error('The 3D models did not load', { cause }), { code: 'LOOK_FAILED' });
    }
  }
  if (!looks.length || looks.includes('paper')) await preparePaper(board);
  lastFrame.key = null;
}

// captions: false for none, true for those of the look, or what the person chose for them. See caption-style.js
const choiceOf = (captions) => (captions === true ? undefined : captions);

// Draws a frame of an AI clip, optionally with the storyboard's captions.
export function drawOver(ctx, board, picture, t, { captions = true } = {}) {
  if (picture) ctx.drawImage(picture, 0, 0, W, H);
  if (!captions) return;
  const scene = board.scenes[sceneAt(board, t)];
  drawCaptions(ctx, 'film', STYLES.film, scene.words, t - scene.start, choiceOf(captions));
}

// One quiet line under the picture. The conductor draws it over the last moments of a reel, in any look.
// Captions at the bottom need that place, so then it goes to the top.
export function drawEndLine(ctx, S, captions) {
  const st = STYLES[S];
  const text = 'Made free with AnimationFarm';
  const font = (size) => fontOf(st, size);
  const low = S === 'chalk' ? 1590 : 1500; // the floor of the chalkboard would run through it higher up
  const y = captions?.position === 'bottom' ? 380 : low;
  ctx.save();
  ctx.font = font(40);
  ctx.font = font(Math.min(40, Math.floor((40 * 880) / ctx.measureText(text).width))); // the pixel font is wide
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // The hill in a pencil sketch sometimes runs right through this line.
  ctx.lineJoin = 'round';
  ctx.lineWidth = 12;
  ctx.strokeStyle = st.drawn ? st.bg : st.ink;
  ctx.strokeText(text, 540, y);
  ctx.fillStyle = st.cap;
  ctx.fillText(text, 540, y);
  ctx.restore();
}

// ---------- one frame ----------
const page = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
const lastFrame = { key: null, board: null };
let nextFrame;
// The frames of the person's own clips that draw() needs at `t`, for the clips module to read: this scene's,
// and during a transition the last one of the scene before, which it leaves from. Thumbnails have no transitions.
export function clipsAt(board, S, t, { small = false } = {}) {
  const i = sceneAt(board, t);
  const [scene, prev] = [board.scenes[i], board.scenes[i - 1]];
  const leaving = prev?.clip && !small && (t - scene.start) / LENGTH[S] < 1;
  return [
    ...(scene.clip ? [{ scene: i, name: scene.clip, at: t - scene.start }] : []),
    ...(leaving ? [{ scene: i - 1, name: prev.clip, at: scene.start - prev.start - 1 / FPS, still: true }] : []),
  ];
}

// Thumbnails skip transitions and captions. Full-size frames can omit captions independently.
// footage: the frames of the person's own clips, by scene: this scene's at `t`, and the last one of the scene before.
export function draw(ctx, board, S, t, { small = false, captions = true, footage } = {}) {
  const i = sceneAt(board, t);
  const scene = board.scenes[i];
  const k = (t - scene.start) / LENGTH[S];
  if (small || i === 0 || k >= 1) picture(ctx, board, S, t, i, small, footage);
  else {
    lastFrame.canvas ??= page();
    nextFrame ??= page();
    const key = `${S}/${i}/${board.scenes[i - 1].clip ?? ''}`;
    if (lastFrame.key !== key || lastFrame.board !== board) {
      const c = lastFrame.canvas.getContext('2d', { alpha: false });
      picture(c, board, S, scene.start - 1 / FPS, i - 1, false, footage);
      Object.assign(lastFrame, { key, board });
    }
    const n = nextFrame.getContext('2d', { alpha: false });
    picture(n, board, S, t, i, false, footage);
    ctx.drawImage(nextFrame, 0, 0, W, H);
    transition(ctx, lastFrame.canvas, nextFrame, S, i, clamp(k));
  }
  if (!small && captions) drawCaptions(ctx, S, STYLES[S], scene.words, t - scene.start, choiceOf(captions));
}
