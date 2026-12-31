// The figure of the Stickman, Chalkboard and Pixel looks: nine poses, five faces and a mouth that speaks.
import { clamp } from './maths.js';
import { lerp, limb, trace } from './pen.js';

// Angles in degrees, 0 = straight down, positive = towards the viewer's right. Each pair is [left, right].
// ua, la: upper and lower arm. th, sh: upper and lower leg.
const POSES = {
  stand: { lean: 0, ua: [-14, 14], la: [-6, 6], th: [-9, 9], sh: [-4, 4] },
  think: { lean: 3, ua: [-16, 40], la: [-8, 158], th: [-9, 9], sh: [-4, 4] },
  point: { lean: 2, ua: [-18, 98], la: [-8, 100], th: [-10, 10], sh: [-4, 4] },
  present: { lean: 0, ua: [-60, 60], la: [-105, 105], th: [-10, 10], sh: [-4, 4] },
  celebrate: { lean: 0, ua: [-112, 112], la: [-146, 146], th: [-14, 14], sh: [-8, 8] },
  shrug: { lean: 0, ua: [-42, 42], la: [-128, 128], th: [-9, 9], sh: [-4, 4] },
  tired: { lean: 13, ua: [-4, 16], la: [2, 22], th: [-7, 9], sh: [-10, 0] },
  push: { lean: 20, ua: [70, 84], la: [92, 88], th: [-34, 24], sh: [-26, -8] },
  walk: { lean: 5, ua: [0, 0], la: [0, 0], th: [0, 0], sh: [0, 0] },
};
const mix = (a, b, k) =>
  Object.fromEntries(
    Object.keys(a).map((n) => [n, Array.isArray(a[n]) ? a[n].map((v, i) => lerp(v, b[n][i], k)) : lerp(a[n], b[n], k)]),
  );

// side: -1 turns the pose to the viewer's left. up: the picture is above the head.
function poseAt(name, t, side, up) {
  const p = structuredClone(POSES[name] ?? POSES.stand);
  if (up && name === 'present') Object.assign(p, { ua: [-118, 118], la: [-152, 152] });
  if (name === 'walk') {
    const s = Math.sin(t * 7);
    const c = Math.cos(t * 7);
    p.th = [s * 28, -s * 28];
    p.sh = [s * 14 - 16 * clamp(c), -s * 14 - 16 * clamp(-c)];
    p.ua = [-s * 26, s * 26];
    p.la = [-s * 26 + 16, s * 26 + 16];
  }
  if (name === 'celebrate') {
    const s = Math.sin(t * 9) * 11;
    p.ua = [p.ua[0] + s, p.ua[1] + s];
    p.la = [p.la[0] + s * 1.6, p.la[1] + s * 1.6];
    p.hop = Math.abs(Math.sin(t * 5)) * 46;
  }
  if (name === 'shrug') {
    const s = Math.sin(t * 3) * 6;
    p.la = [p.la[0] - s, p.la[1] + s];
  }
  if (name === 'push') p.lean += Math.sin(t * 10) * 2;
  p.lean += Math.sin(t * 2.1) * 1.4;
  p.hop ??= 0;
  p.bob = Math.sin(t * 2.6) * 4;
  if (side >= 0) return p;
  const other = ([a, b]) => [-b, -a];
  return { ...p, lean: -p.lean, ua: other(p.ua), la: other(p.la), th: other(p.th), sh: other(p.sh) };
}

// Where the joints are. x, ground: where the feet stand.
function skeleton(x, ground, pose) {
  const go = (p, degrees, length) => {
    const a = (degrees * Math.PI) / 180;
    return [p[0] + Math.sin(a) * length, p[1] + Math.cos(a) * length];
  };
  const LEG = 128;
  const down = (degrees) => Math.cos((degrees * Math.PI) / 180) * LEG;
  const legs = Math.max(...[0, 1].map((i) => down(pose.th[i]) + down(pose.sh[i])));
  const hip = [x, ground - legs - pose.hop];
  const neck = go(hip, 180 - pose.lean, 196 + pose.bob * 0.5);
  const sho = go(hip, 180 - pose.lean, 172);
  const el = pose.ua.map((a) => go(sho, a, 104));
  const kn = pose.th.map((a) => go(hip, a, LEG));
  return {
    hip,
    neck,
    head: go(neck, 180 - pose.lean * 1.2, 92),
    sho,
    el,
    ha: el.map((e, i) => go(e, pose.la[i], 98)),
    kn,
    fo: kn.map((k, i) => go(k, pose.sh[i], LEG)),
    r: 74,
  };
}

// Where the joints are and how the face looks. The Chalkboard character stands on the same bones.
// from: the pose before, and k: 0 to 1, how far the new one is. talk: how open the mouth is.
export const body = ({ x, ground, pose, from, k, emotion, side, up, talk, t }) => ({
  joints: skeleton(x, ground, mix(poseAt(from, t, side, up), poseAt(pose, t, side, up), k)),
  face: { emotion, talk, side: side || 1, blink: t % 3.1 < 0.12 },
});

// look: 'stickman' | 'pixel'
export function figure(ctx, look, style, actor) {
  const { joints, face } = body(actor);
  const second = actor.speaker === 1; // the other person in a conversation
  if (look === 'pixel') sprite(ctx, style, joints, face, second ? FRIEND : HERO);
  else sketch(ctx, second ? { ...style, accent: '#2C62B0' } : style, joints, face, actor, second);
}

function sketch(ctx, style, k, face, { t, boil }, second) {
  const width = 13;
  const line = (a, b, seed, amp = 2.1) => limb(ctx, a, b, width, style.ink, amp, boil + seed);
  [
    [k.hip, k.kn, k.fo],
    [k.sho, k.el, k.ha],
  ].forEach(([start, middle, end], q) =>
    [0, 1].forEach((i) => {
      line(start, middle[i], q * 9 + i);
      line(middle[i], end[i], q * 9 + i + 4);
    }),
  );
  line(k.hip, k.neck, 30);
  [0, 1].forEach((i) => line(k.fo[i], [k.fo[i][0] + 30 * face.side, k.fo[i][1]], i + 40, 1));
  const round = Array.from({ length: 27 }, (_, i) => [
    k.head[0] + Math.cos((i / 26) * 6.283) * k.r,
    k.head[1] + Math.sin((i / 26) * 6.283) * k.r,
  ]);
  trace(ctx, round, 2.1, boil + 50);
  ctx.closePath();
  ctx.fillStyle = '#FFFDF6';
  ctx.fill();
  ctx.lineWidth = width;
  ctx.strokeStyle = style.ink;
  ctx.stroke();
  if (second) mop(ctx, k, face.side, style.ink, boil);
  // the scarf, which blows backwards
  const [x, y] = k.neck;
  const s = face.side;
  const blow = Math.sin(t * 4) * 12;
  ctx.fillStyle = style.accent;
  ctx.beginPath();
  ctx.moveTo(x - 46 * s, y - 8);
  ctx.quadraticCurveTo(x, y + 26, x + 46 * s, y - 8);
  ctx.lineTo(x + 34 * s, y + 26);
  ctx.quadraticCurveTo(x, y + 48, x - 30 * s, y + 24);
  ctx.lineTo(x - (96 + blow) * s, y + 52 - blow);
  ctx.lineTo(x - (84 + blow) * s, y + 10 - blow);
  ctx.closePath();
  ctx.fill();
  drawnFace(ctx, k, face, style.ink);
}

// Short hair that stands up, so the two people differ in more than the colour of a scarf.
function mop(ctx, { head: [x, y], r }, side, ink, boil) {
  const tufts = Array.from({ length: 11 }, (_, i) => {
    const angle = Math.PI * (1.12 + i * 0.076);
    const far = r * (i % 2 ? 1.38 : 1);
    return [x + Math.cos(angle) * far - side * r * 0.12, y + Math.sin(angle) * far];
  });
  trace(ctx, tufts, 2.1, boil + 60);
  ctx.closePath();
  ctx.fillStyle = ctx.strokeStyle = ink;
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
}

export function drawnFace(ctx, { head, r }, { emotion, talk, side, blink }, ink) {
  const x = head[0] + r * 0.1 * side;
  const eyes = head[1] - r * 0.08;
  const e = r * 0.1;
  const arc = (...a) => (ctx.beginPath(), ctx.arc(...a), ctx.stroke());
  ctx.fillStyle = ctx.strokeStyle = ink;
  ctx.lineWidth = r * 0.085;
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    const eye = x + s * r * 0.34;
    if (blink) arc(eye, eyes, e * 1.2, 0, Math.PI);
    else if (emotion === 'happy') arc(eye, eyes + e * 0.7, e * 1.2, Math.PI, 0);
    else {
      ctx.beginPath();
      ctx.ellipse(eye, eyes, e, emotion === 'surprised' ? e * 1.7 : e * 1.25, 0, 0, 7);
      ctx.fill();
    }
    if (emotion !== 'angry' && emotion !== 'sad') continue;
    const slope = (emotion === 'angry' ? s : -s) * r * 0.09; // the inner end is low when angry, high when sad
    ctx.beginPath();
    ctx.moveTo(eye - r * 0.16, eyes - r * 0.28 - slope);
    ctx.lineTo(eye + r * 0.16, eyes - r * 0.28 + slope);
    ctx.stroke();
  }
  const mouth = head[1] + r * 0.42;
  if (talk > 0.1) {
    const smile = emotion === 'happy';
    ctx.beginPath();
    if (smile) ctx.ellipse(x, mouth - r * 0.06, r * 0.27, r * (0.1 + 0.27 * talk), 0, 0, Math.PI);
    else ctx.ellipse(x, mouth, r * (0.2 - 0.05 * talk), r * (0.05 + 0.18 * talk), 0, 0, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (emotion === 'happy') arc(x, mouth - r * 0.12, r * 0.28, 0.15, Math.PI - 0.15);
  else if (emotion === 'sad' || emotion === 'angry') arc(x, mouth + r * 0.2, r * 0.24, Math.PI + 0.25, -0.25);
  else if (emotion === 'surprised') {
    ctx.beginPath();
    ctx.ellipse(x, mouth, r * 0.12, r * 0.17, 0, 0, 7);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(x - r * 0.17, mouth);
    ctx.lineTo(x + r * 0.17, mouth);
    ctx.stroke();
  }
}

// ---------- pixel ----------
const HERO = { skin: '#FF936B', hair: '#452353', cloth: '#007886', legs: '#465386' };
const FRIEND = { skin: '#995323', hair: '#FFDE65', cloth: '#7F3F84', legs: '#134331', scarf: '#21B5AE' };
// Every width is a whole number of blocks, with an edge of one block around it.
function sprite(ctx, style, k, face, wear) {
  const { skin, cloth, legs, scarf = style.accent } = wear;
  const c = style.cell;
  const cut = (a, b, blocks, color) => {
    limb(ctx, a, b, (blocks + 2) * c, style.ink);
    limb(ctx, a, b, blocks * c, color);
  };
  [0, 1].forEach((i) => {
    cut(k.hip, k.kn[i], 4, legs);
    cut(k.kn[i], k.fo[i], 4, legs);
    cut(k.fo[i], [k.fo[i][0] + 24 * face.side, k.fo[i][1]], 3, scarf);
  });
  const arm = (i) => {
    cut(k.sho, k.el[i], 4, cloth);
    cut(k.el[i], k.ha[i], 3, skin);
  };
  const front = face.side > 0 ? 1 : 0;
  arm(1 - front);
  cut([k.hip[0], k.hip[1] - 14], [k.sho[0], k.sho[1] + 14], 10, cloth);
  arm(front);
  const [x, y] = k.head.map((v) => Math.round(v / c));
  const disc = (r, color, from = -r) => {
    ctx.fillStyle = color;
    for (let row = from; row <= r; row++) {
      const half = Math.round(Math.sqrt((r + 0.4) ** 2 - row * row));
      ctx.fillRect((x - half) * c, (y + row) * c, half * 2 * c, c);
    }
  };
  const r = Math.round(k.r / c);
  disc(r + 1, style.ink);
  disc(r, skin);
  blocks(ctx, c, wear.hair, hair(r, face.side), x, y);
  cut([k.neck[0] - 30, k.neck[1] + 8], [k.neck[0] + 30, k.neck[1] + 8], 2, scarf);
  blocks(ctx, c, style.ink, features(face), x + face.side, y);
  if (face.talk > 0.35) blocks(ctx, c, style.accent, [[-1, 4, 2, 1]], x + face.side, y);
}
// Each block is [x, y, width, height], counted from the middle of the head.
function blocks(ctx, c, color, list, x, y) {
  ctx.fillStyle = color;
  for (const [a, b, w, h] of list) ctx.fillRect((x + a) * c, (y + b) * c, w * c, h * c);
}
const hair = (r, side) =>
  Array.from({ length: r - 2 }, (_, i) => {
    const row = -r + i;
    const half = Math.round(Math.sqrt((r + 0.4) ** 2 - row * row));
    const back = i > 3 ? 3 + ((i * 2) % 3) : half * 2; // the fringe is short in front and long behind
    return [side > 0 ? -half : half - back, row, back, 1];
  });
function features({ emotion, talk, blink }) {
  const eye = blink ? [0, 1] : emotion === 'happy' ? [-1, 2] : emotion === 'surprised' ? [-2, 4] : [-1, 3];
  const list = [-4, 2].map((x) => [x, eye[0], 2, eye[1]]);
  if (emotion === 'angry') list.push([-5, -3, 2, 1], [-3, -2, 2, 1], [1, -2, 2, 1], [3, -3, 2, 1]);
  if (emotion === 'sad') list.push([-5, -2, 2, 1], [-3, -3, 2, 1], [1, -3, 2, 1], [3, -2, 2, 1]);
  if (talk > 0.1) list.push([-2, 3, 4, talk > 0.35 ? 3 : 2]);
  else if (emotion === 'happy') list.push([-3, 3, 1, 1], [2, 3, 1, 1], [-2, 4, 4, 1]);
  else if (emotion === 'sad' || emotion === 'angry') list.push([-3, 5, 1, 1], [2, 5, 1, 1], [-2, 4, 4, 1]);
  else if (emotion === 'surprised') list.push([-1, 3, 2, 3]);
  else list.push([-2, 4, 4, 1]);
  return list;
}
