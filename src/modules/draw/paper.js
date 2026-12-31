// Paper look. Art, puppet and cutting code come from eydrenn/collage-motion (MIT), unchanged.
// We add our own drawings, cast, speech and movement. Cut each piece once, then move the bitmaps.
import { generate } from '@collage/scripts/lib/generate.mjs';
import { character, POSES } from '@collage/scripts/lib/character.mjs';
import { createContext } from '@collage/scripts/lib/paper.mjs';
import { mosaic, band } from '@collage/scripts/lib/background.mjs';
import palette from '@collage/kit/palette.json';
import metrics from '@collage/kit/metrics.json';
import { ARTMAP } from './paper-map.js';
import { heroOf } from './cast.js';
import { inside } from './safe.js';
const files = import.meta.glob('../../../vendor/collage-motion/assets/src/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const ART = Object.fromEntries(Object.entries(files).map(([k, v]) => [k.split('/').pop().slice(0, -4), v]));
// Drawings of our own. Each one is fetched when a script needs it.
const OURS = import.meta.glob('./paper-art/*.svg', { query: '?raw', import: 'default' });
const ours = (piece) => OURS[`./paper-art/${piece}.svg`];
const pieceOf = (icon) => ARTMAP[icon] ?? icon;
const kit = { palette, metrics },
  cache = new Map(),
  busy = new Map();
const PEOPLE = {
  fern: {
    body: 'medium',
    head: 'round',
    skin: 'skin-dark',
    hair: { style: 'bun', color: 'black' },
    outfit: { type: 'shirt', color: 'yellow' },
    pants: 'navy',
    shoes: 'brick',
  },
  robin: {
    body: 'medium',
    head: 'square',
    skin: 'skin-medium',
    hair: { style: 'quiff', color: 'brick' },
    outfit: { type: 'tshirt', color: 'teal', detail: 'cream' },
    pants: 'purple',
    shoes: 'orange',
  },
};
// Degrees for each part of the puppet, clockwise. lean bends it at the waist.
// step (0 to 1) lifts its feet in turn, and sag (0 to 1) lets it hang to the side that has room.
const POSE = {
  stand: {},
  think: { 'arm-right': 26, 'forearm-right': 138, head: -6 },
  point: POSES.point,
  present: POSES.present,
  celebrate: POSES.cheer,
  shrug: { ...POSES.shrug, 'forearm-left': 100, 'forearm-right': -100 },
  tired: { sag: 1 },
  push: { 'arm-left': -84, 'arm-right': -90, lean: 7 },
  walk: { step: 1 },
};
const REST = { 'arm-left': 0, 'arm-right': 0, head: 0, lean: 0, step: 0, sag: 0 };
// Paper pieces in the background: [art, x, y, size, tilt]
const DECOR = {
  outside: [
    ['sun', 880, 640, 230, 0.1],
    ['cloud', 230, 620, 300, -0.04],
    ['cloud', 700, 830, 210, 0.05],
    ['tree', 130, 1270, 460, -0.03],
    ['tree', 985, 1330, 340, 0.04],
  ],
  city: [
    ['building', 150, 1130, 660, -0.02],
    ['building', 930, 1180, 560, 0.02],
    ['building', 560, 1260, 380, 0],
    ['cloud', 800, 640, 260, 0.03],
  ],
  room: [
    ['bookshelf', 150, 1190, 520, -0.02],
    ['lamp', 965, 1180, 520, 0.02],
    ['picture', 530, 685, 210, 0.05],
  ],
  night: [
    ['moon', 850, 640, 250, 0.1],
    ['star', 200, 610, 90, 0.2],
    ['star', 420, 760, 60, -0.2],
    ['star', 640, 590, 70, 0.1],
    ['tree', 120, 1290, 430, -0.03],
  ],
};
const wrap = (w, h, defs, body, k) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${Math.ceil(w * k)}" height="${Math.ceil(h * k)}"><defs>${defs}</defs>${body}</svg>`;
async function raster(svg) {
  const im = new Image(),
    u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  im.src = u;
  await im.decode();
  const c = document.createElement('canvas');
  c.width = im.width;
  c.height = im.height;
  c.getContext('2d').drawImage(im, 0, 0);
  URL.revokeObjectURL(u);
  return c;
}
const once = (key, make) =>
  cache.has(key)
    ? undefined
    : busy.get(key) ||
      busy
        .set(
          key,
          make()
            .then((v) => void cache.set(key, v))
            .finally(() => busy.delete(key)),
        )
        .get(key);
const COLORS = {
  outside: ['sky', 'green'],
  room: ['mustard', 'brown'],
  night: ['navy', 'graphite'],
  city: ['teal', 'gray'],
};
const col = (n, d) => palette.paper[n] || d;
const bg = (name) =>
  once('bg' + name, async () => {
    const [a, b] = COLORS[name] || COLORS.outside,
      c = createContext('bg' + name, kit, 1);
    const back = { outside: '#7DB9CC', room: '#DDB65A', night: '#27325F', city: '#3F8391' }[name] || col(a, '#7DB9CC'),
      floor = { outside: '#5E9C5C', room: '#A8683C', night: '#3A3F63', city: '#7C7F86' }[name] || col(b, '#5E9C5C');
    const s =
      mosaic({ width: 1180, height: 2020, color: back, seed: name.length }, c) +
      band({ width: 1180, y: 1440, height: 620, color: floor }, c);
    return raster(wrap(1180, 2020, c.defs(), s, 1));
  });
// In the generator the mouth is the last piece on the head (two pieces for a smile or teeth).
// Group it separately, so it can open without redrawing the character.
function speakingDoll(person, face) {
  const svg = character({ ...PEOPLE[person], face }, palette);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const head = doc.getElementById('head');
  const lips = [...head.children].slice(face === 'happy' || face === 'angry' ? -2 : -1);
  const mouth = doc.createElementNS(head.namespaceURI, 'g');
  mouth.id = 'mouth';
  // The cutter only separates nested groups with a pivot. On both heads the lips sit 34 units above the neck.
  const [x, neck] = head.getAttribute('data-pivot').split(',').map(Number);
  mouth.setAttribute('data-pivot', [x, neck - 34].join(','));
  mouth.append(...lips);
  head.append(mouth);
  return new XMLSerializer().serializeToString(doc.documentElement);
}
const doll = (person, emo) =>
  once(person + emo, async () => {
    const g = generate(speakingDoll(person, emo), person + emo, kit, {});
    const k = 1.3,
      parts = await Promise.all(
        g.fragments.map(async (f) => ({
          ...g.meta.parts.find((p) => p.id === f.id),
          im: await raster(wrap(g.width, g.height, g.defs, f.svg, k)),
        })),
      );
    return { w: g.width, h: g.height, k, parts };
  });
const art = (icon, piece = pieceOf(icon)) =>
  once('ar' + icon, async () => {
    const g = generate(ART[piece] ?? (await ours(piece)()), 'ar' + icon, kit, {});
    return raster(wrap(g.width, g.height, g.defs, g.body, (370 / Math.max(g.width, g.height)) * 1.1));
  });
export const prepare = (board) =>
  Promise.all(
    board.scenes.flatMap((s) => [
      bg(s.setting),
      ...(DECOR[s.setting] ?? DECOR.outside).map(([piece]) => ART[piece] && art('bg-' + piece, piece)),
      ...s.actors.map((a) => doll(heroOf('paper', board.title, s.speaker), a.emotion)),
      ...s.props
        .filter(({ icon }) => ART[pieceOf(icon)] || ours(pieceOf(icon)))
        .map(({ icon }) => art(icon)?.catch(() => {})), // a drawing that did not arrive is shown as a sticker
    ]),
  );
export function paperBg(ctx, name, t, props) {
  const c = cache.get('bg' + name);
  if (!c) {
    ctx.fillStyle = '#7DB9CC';
    ctx.fillRect(0, 0, 1080, 1920);
  } else ctx.drawImage(c, -50, -50);
  for (const [piece, x, y, size, tilt] of DECOR[name] ?? DECOR.outside) {
    if (props.some((p) => pieceOf(p.icon) === piece || (piece === 'picture' && p.at === 'top'))) continue;
    const im = cache.get('arbg-' + piece);
    if (!im) continue;
    const k = size / Math.max(im.width, im.height);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt + Math.sin(t * 1.1 + x) * 0.012);
    ctx.scale(k, k);
    ctx.drawImage(im, -im.width / 2, -im.height / 2);
    ctx.restore();
  }
}
export function paperProp(ctx, p, sc, x, y, rot) {
  const c = cache.get('ar' + p.icon);
  if (!c) return false;
  const k = p.size * Math.min(1.15 / Math.max(c.width, c.height), 1.06 / c.width); // a wide one leaves room for the head
  ctx.save();
  ctx.translate(x - p.x + 540 + inside(p.x - 540, (c.width * k) / 2, 540), y); // all of it stays on the screen
  ctx.rotate(rot);
  ctx.scale(k * sc, k * sc);
  if (p.motion === 'draw') {
    // comes into view from left to right
    ctx.beginPath();
    ctx.rect(-c.width / 2, -c.height / 2, c.width * (1 - (1 - Math.min(1, p.age / 0.8)) ** 3), c.height);
    ctx.clip();
  }
  ctx.drawImage(c, -c.width / 2, -c.height / 2);
  ctx.restore();
  return true;
}
const mixPose = (a, b, k) => {
  const o = {};
  for (const n of new Set([...Object.keys(a), ...Object.keys(b)])) o[n] = (a[n] || 0) + ((b[n] || 0) - (a[n] || 0)) * k;
  return o;
};
export function paperActor(ctx, a, { title, speaker, x, ground, t, from, k, hop, talk, side }) {
  const d = cache.get(heroOf('paper', title, speaker) + a.emotion);
  if (!d) return;
  const pose = mixPose({ ...REST, ...POSE[from] }, POSE[a.pose] ?? {}, k),
    S = 700 / (d.h - 10),
    step = Math.sin(t * 7) * pose.step,
    sag = pose.sag * 5;
  pose.head += Math.sin(t * 2.2) * 2.2 + sag * 2;
  pose.lean += sag - step * 3;
  pose['arm-left'] += step * 16 - sag;
  pose['arm-right'] += step * 16 - sag;
  if (a.pose === 'celebrate') {
    pose['arm-left'] += Math.sin(t * 9) * 9;
    pose['arm-right'] -= Math.sin(t * 9) * 9;
  }
  if (a.pose === 'push') pose.lean += Math.sin(t * 10) * 2;
  if (a.pose === 'point' || a.pose === 'present') pose['arm-right'] += Math.sin(t * 3) * 3;
  ctx.save();
  ctx.translate(x, ground - hop);
  ctx.rotate(Math.sin(t * 1.7) * 0.012);
  ctx.scale(side < 0 ? -S : S, S * (1 + Math.sin(t * 2.6) * 0.006));
  ctx.translate(-d.w / 2, -d.h + 12);
  const one = (p) => {
    const r = ((pose[p.id] || 0) * Math.PI) / 180;
    ctx.save();
    ctx.translate(...p.pivot);
    ctx.rotate(r);
    if (p.id === 'mouth') {
      const h = p.box[3] - p.box[1];
      ctx.scale(1 - 0.2 * talk, 1 + ((37 - h) / h) * talk);
    }
    ctx.translate(-p.pivot[0], -p.pivot[1]);
    if (p.id === 'legs' && step) {
      // both legs are one piece of paper, so each half is lifted on its own
      const w = p.im.width / 2,
        h = p.im.height;
      ctx.drawImage(p.im, 0, 0, w, h, 0, -20 * Math.max(0, step), w / d.k, h / d.k);
      ctx.drawImage(p.im, w, 0, w, h, w / d.k, -20 * Math.max(0, -step), w / d.k, h / d.k);
    } else ctx.drawImage(p.im, 0, 0, p.im.width / d.k, p.im.height / d.k);
    d.parts.filter((c) => c.parent === p.id).forEach(one);
    ctx.restore();
  };
  const hip = d.parts.find((p) => p.id === 'torso').pivot;
  one(d.parts.find((p) => p.id === 'legs'));
  ctx.translate(...hip);
  ctx.rotate((pose.lean * Math.PI) / 180);
  ctx.translate(-hip[0], -hip[1]);
  d.parts.filter((p) => !p.parent && p.id !== 'legs').forEach(one);
  ctx.restore();
}
