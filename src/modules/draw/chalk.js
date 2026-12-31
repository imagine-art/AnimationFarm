// The Chalkboard look: a green board, places and a child drawn with coloured chalk, and an eraser between the scenes.
// Everything in chalk goes on a layer of its own. The grain of the board is then cut out of it, as on a real board.
import rough from 'roughjs';
import { body, drawnFace } from './figure.js';
import { hash } from './maths.js';
import { limb, trace } from './pen.js';

const W = 1080;
const H = 1920;
const EDGE = 80; // the camera moves, so the board is a little larger than the picture
const LEDGE = 1668;
const CHALK = {
  white: '#F4F1E6',
  yellow: '#FBE07A',
  pink: '#F7A8B8',
  blue: '#93CBEE',
  green: '#A8DB94',
  orange: '#F8B77A',
};
export const COLOURS = [CHALK.yellow, CHALK.pink, CHALK.blue, CHALK.green, CHALK.orange];

const sheet = (width, height) => {
  const canvas = new OffscreenCanvas(width, height);
  return [canvas, canvas.getContext('2d')];
};
const cache = new Map();
const once = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

// ---------- the board ----------
// Cloths and erasers leave soft streaks behind. They never move, so they are painted once.
function paintBoard() {
  const [canvas, ctx] = sheet(W + 2 * EDGE, H + 2 * EDGE);
  ctx.translate(EDGE, EDGE);
  ctx.fillStyle = '#28483C';
  ctx.fillRect(-EDGE, -EDGE, W + 2 * EDGE, H + 2 * EDGE);
  for (let i = 0; i < 26; i++) {
    const [a, b, c, d] = [1, 2, 3, 4].map((n) => hash(i * 7.3 + n));
    ctx.save();
    ctx.translate(a * W, b * LEDGE);
    ctx.rotate((d - 0.5) * 1.1);
    ctx.scale(2.6, 0.5 + 0.4 * c);
    const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, 190);
    cloud.addColorStop(0, `rgba(226,238,228,${0.05 + 0.05 * c})`);
    cloud.addColorStop(1, 'rgba(226,238,228,0)');
    ctx.fillStyle = cloud;
    ctx.fillRect(-190, -190, 380, 380);
    ctx.restore();
  }
  const shade = ctx.createRadialGradient(540, 860, 520, 540, 860, 1250);
  shade.addColorStop(0, 'rgba(8,22,17,0)');
  shade.addColorStop(1, 'rgba(8,22,17,.5)');
  ctx.fillStyle = shade;
  ctx.fillRect(-EDGE, -EDGE, W + 2 * EDGE, H + 2 * EDGE);
  paintLedge(ctx);
  return canvas;
}

// The wooden ledge with chalk and an eraser on it, and the wall under the board.
function paintLedge(ctx) {
  const wide = [-EDGE, W + 2 * EDGE];
  const bar = (y, height, colour) => {
    ctx.fillStyle = colour;
    ctx.fillRect(wide[0], y, wide[1], height);
  };
  bar(LEDGE + 60, H, '#E7D3AE');
  bar(LEDGE + 60, 26, 'rgba(70,40,20,.22)');
  bar(LEDGE, 62, '#A86F3F');
  bar(LEDGE, 14, '#C98F58');
  bar(LEDGE + 52, 10, '#7E4F2B');
  const stick = (x, length, colour) => {
    ctx.lineCap = 'round';
    for (const [y, width, shade] of [
      [LEDGE - 6, 22, 'rgba(10,25,20,.35)'],
      [LEDGE - 10, 20, colour],
      [LEDGE - 15, 5, 'rgba(255,255,255,.45)'],
    ]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = shade;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + length, y);
      ctx.stroke();
    }
  };
  stick(150, 92, CHALK.white);
  stick(278, 60, CHALK.yellow);
  stick(372, 78, CHALK.pink);
  ctx.fillStyle = '#3B3F4A';
  ctx.beginPath();
  ctx.roundRect(720, LEDGE - 58, 190, 34, 10);
  ctx.fill();
  ctx.fillStyle = '#D9D4C4';
  ctx.fillRect(724, LEDGE - 28, 182, 28);
}

// Small holes where the chalk did not reach the board, in a tile that repeats.
function paintGrain() {
  const size = 420;
  const [canvas, ctx] = sheet(size, size);
  const picture = ctx.createImageData(size, size);
  const at = (x, y) => hash(x * 1.7 + y * 311.3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const fine = at(x, y);
      const coarse = at(size + (x >> 1), y >> 1); // twice as large
      const cover = 0.5 * fine + 0.5 * coarse;
      picture.data[4 * (y * size + x) + 3] = 255 * Math.min(1, Math.max(0.12, (cover - 0.16) * 4.2));
    }
  ctx.putImageData(picture, 0, 0);
  return canvas;
}

// The layer for everything in chalk, empty.
let layer;
let chalkCtx;
export function chalkLayer() {
  if (!layer) [layer, chalkCtx] = sheet(W, H);
  chalkCtx.clearRect(0, 0, W, H);
  return chalkCtx;
}

// Puts the board on ctx and the chalk of the layer on the board. lens: moves a context the way the camera moves.
export function toBoard(ctx, lens) {
  const whole = [-EDGE, -EDGE, W + 2 * EDGE, H + 2 * EDGE];
  ctx.save();
  lens(ctx);
  ctx.drawImage(once('board', paintBoard), -EDGE, -EDGE);
  ctx.restore();
  chalkCtx.save();
  lens(chalkCtx);
  chalkCtx.globalCompositeOperation = 'destination-in';
  chalkCtx.fillStyle = once('grain', () => chalkCtx.createPattern(paintGrain(), 'repeat'));
  chalkCtx.fillRect(...whole);
  chalkCtx.restore();
  ctx.drawImage(layer, 0, 0, W, H);
}

// ---------- the places ----------
const pen = rough.generator();
const chalk = (stroke, seed, more = {}) => ({
  seed: seed + 1,
  roughness: 1.8,
  stroke,
  strokeWidth: 7,
  fillWeight: 6,
  hachureGap: 24,
  hachureAngle: -41,
  ...more,
});
const filled = (colour, seed, more) => chalk(colour, seed, { fill: colour, fillStyle: 'hachure', ...more });
const { white, yellow, pink, blue, green, orange } = CHALK;
// How high the hills are at five places from left to right.
const hills = (heights, g, options) =>
  pen.curve(
    heights.map((height, i) => [-60 + i * 300, g - height]),
    options,
  );
const star = (x, y, r, s) => [
  pen.line(x - r, y, x + r, y, chalk(yellow, s, { strokeWidth: 5 })),
  pen.line(x, y - r, x, y + r, chalk(yellow, s, { strokeWidth: 5 })),
];

// The first list is what a picture of the same thing replaces: the sun, the moon or the window.
const PLACES = {
  outside: (s, g) => [
    [
      pen.circle(890, 640, 150, filled(yellow, s, { hachureGap: 18 })),
      ...Array.from({ length: 10 }, (_, i) => {
        const [x, y] = [Math.cos((i / 10) * 6.283), Math.sin((i / 10) * 6.283)];
        return pen.line(890 + x * 104, 640 + y * 104, 890 + x * 142, 640 + y * 142, chalk(yellow, s + i));
      }),
    ],
    [
      pen.path(
        'M150 690 q-62 -4 -50 -52 q10 -40 56 -30 q22 -56 80 -34 q58 -20 66 40 q52 6 40 50 q-8 28 -44 26 Z',
        chalk(white, s),
      ),
      hills([60, 230, 90, 220, 110], g, chalk(green, s, { strokeWidth: 9 })),
      ...[120, 300, 820, 980].flatMap((x, i) => [
        pen.line(x, g + 4, x - 4, g - 62, chalk(green, s + i)),
        pen.circle(x - 4, g - 80, 40, filled([pink, blue, orange, pink][i], s + i, { hachureGap: 12 })),
      ]),
    ],
  ],
  city: (s, g) => [
    [],
    [
      [40, 200, 520, pink],
      [262, 170, 700, blue],
      [656, 190, 610, yellow],
      [868, 180, 450, green],
    ].flatMap(([x, w, h, colour], i) => [
      pen.rectangle(x, g - h, w, h, chalk(colour, s + i)),
      ...[0, 1, 2].flatMap((row) =>
        [0, 1].map((column) =>
          pen.rectangle(
            x + 32 + column * (w / 2 - 14),
            g - h + 48 + row * 122,
            w / 2 - 52,
            62,
            (row + column + i) % 3
              ? chalk(colour, s + row, { strokeWidth: 5 })
              : filled(colour, s + row, { strokeWidth: 5, hachureGap: 13 }),
          ),
        ),
      ),
    ]),
  ],
  room: (s, g) => [
    [
      pen.rectangle(425, 586, 230, 175, chalk(white, s)),
      pen.line(540, 586, 540, 761, chalk(white, s)),
      pen.line(425, 673, 655, 673, chalk(white, s)),
    ],
    [
      pen.rectangle(52, g - 420, 226, 420, chalk(orange, s)),
      ...[0, 1].map((row) => pen.line(52, g - 280 + row * 140, 278, g - 280 + row * 140, chalk(orange, s + row))),
      ...[0, 1, 2, 3, 4, 5].map((i) => {
        const row = Math.floor(i / 3);
        const tall = 78 + 22 * hash(i + 3);
        const colour = [pink, blue, yellow, green, pink, blue][i];
        return pen.rectangle(
          76 + (i % 3) * 48,
          g - 286 + row * 140 - tall,
          38,
          tall,
          filled(colour, i, { hachureGap: 13, strokeWidth: 5 }),
        );
      }),
      pen.line(930, g, 930, g - 470, chalk(white, s)),
      pen.polygon(
        [
          [866, g - 470],
          [994, g - 470],
          [962, g - 580],
          [898, g - 580],
        ],
        filled(yellow, s, { hachureGap: 17 }),
      ),
      pen.line(870, g, 990, g, chalk(white, s)),
    ],
  ],
  night: (s, g) => [
    [pen.path('M900 540 a104 104 0 1 0 74 176 a84 84 0 0 1 -74 -176 Z', filled(yellow, s, { hachureGap: 17 }))],
    [
      ...[
        [150, 610, 26],
        [390, 740, 18],
        [610, 600, 22],
        [240, 860, 16],
        [985, 930, 22],
        [70, 1010, 18],
      ].flatMap(([x, y, r], i) => star(x, y, r, s + i)),
      hills([80, 200, 90, 180, 100], g, chalk(blue, s, { strokeWidth: 9 })),
      ...[110, 960].flatMap((x, i) => [
        pen.polygon(
          [
            [x - 62, g - 40],
            [x, g - 230],
            [x + 62, g - 40],
          ],
          chalk(green, s + i),
        ),
        pen.line(x, g - 40, x, g + 6, chalk(orange, s + i, { strokeWidth: 10 })),
      ]),
    ],
  ],
};

const twins = { outside: 'sun', night: 'moon' };
export function chalkPlace(ctx, name, seed, ground, props) {
  const place = Object.hasOwn(PLACES, name) ? name : 'outside';
  const rc = rough.canvas(ctx.canvas);
  rc.ctx = ctx;
  const [first, rest] = once(`${place}/${seed}`, () => PLACES[place](seed * 11, ground));
  const hidden = props.some((p) => p.icon === twins[place]) || (place === 'room' && props.some((p) => p.at === 'top'));
  ctx.save();
  ctx.globalAlpha = 0.62; // the character and the pictures stay in front
  for (const d of hidden ? rest : [...first, ...rest]) rc.draw(d);
  ctx.restore();
  rc.draw(
    once(`floor/${seed}`, () =>
      pen.line(-60, ground + 14, W + 60, ground + 14, chalk(white, seed, { strokeWidth: 9 })),
    ),
  );
}

// ---------- the character ----------
// A child with messy hair and a striped shirt, with the poses and the faces of the other drawn figures.
// The other person in a conversation has a green shirt, orange trousers and two tails in their hair.
const HERO = { shirt: pink, legs: blue, hair: yellow };
const FRIEND = { shirt: green, legs: orange, hair: orange, tails: true };
export function chalkActor(ctx, actor) {
  const wear = actor.speaker === 1 ? FRIEND : HERO;
  const { joints: k, face } = body(actor);
  const { boil } = actor;
  const line = (a, b, seed, colour = white, width = 13) => limb(ctx, a, b, width, colour, 2.1, boil + seed);
  const s = face.side;

  for (const i of [0, 1]) {
    line(k.hip, k.kn[i], i, wear.legs, 22);
    line(k.kn[i], k.fo[i], i + 4, wear.legs, 22);
    line(k.fo[i], [k.fo[i][0] + 34 * s, k.fo[i][1]], i + 40, white, 20);
  }
  line([k.neck[0], k.neck[1] - 14], k.sho, 30);
  shirt(ctx, k, boil, wear.shirt);
  for (const i of [0, 1]) {
    const from = [k.sho[0] + (i ? 34 : -34), k.sho[1] + 8];
    line(from, k.el[i], i + 9);
    line(k.el[i], k.ha[i], i + 13);
  }
  if (wear.tails) tails(ctx, k, boil, wear.hair);
  const round = Array.from({ length: 27 }, (_, i) => [
    k.head[0] + Math.cos((i / 26) * 6.283) * k.r,
    k.head[1] + Math.sin((i / 26) * 6.283) * k.r,
  ]);
  trace(ctx, round, 2.1, boil + 50);
  ctx.closePath();
  wipe(ctx);
  ctx.lineWidth = 13;
  ctx.strokeStyle = white;
  ctx.stroke();
  hair(ctx, k, s, boil, wear.hair);
  drawnFace(ctx, k, face, white);
}

// Clears the place of a picture before it is drawn. lines: [{ m: points, len }]
export function wipeFor(ctx, lines) {
  for (const { m, len } of lines) {
    if (len <= 5) continue;
    trace(ctx, m, 0, 0);
    wipe(ctx);
  }
}

// Takes away the chalk behind the current path, so that the board shows through.
function wipe(ctx) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000'; // any colour that covers fully
  ctx.fill();
  ctx.restore();
}

function shirt(ctx, { sho, hip }, boil, colour) {
  const [dx, dy] = [hip[0] - sho[0], hip[1] - sho[1]];
  const long = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / long, dy / long];
  const at = (along, across) => [sho[0] + ux * along - uy * across, sho[1] + uy * along + ux * across];
  const shape = [at(-6, 40), at(long + 22, 58), at(long + 22, -58), at(-6, -40), at(-6, 40)];
  trace(ctx, shape, 2.1, boil + 60);
  ctx.closePath();
  wipe(ctx);
  ctx.save();
  ctx.clip();
  for (let n = 0; n * 34 < long + 30; n++)
    limb(ctx, at(12 + n * 34, 70), at(12 + n * 34, -70), 15, colour, 2, boil + n);
  ctx.restore();
  trace(ctx, shape, 2.1, boil + 60);
  ctx.closePath();
  ctx.lineWidth = 11;
  ctx.strokeStyle = colour;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function tails(ctx, { head: [x, y], r }, boil, colour) {
  for (const s of [-1, 1]) {
    const loops = Array.from({ length: 9 }, (_, i) => [
      x + s * r * (1 + i * 0.07 + (i % 2) * 0.22),
      y - r * 0.35 + i * r * 0.14,
    ]);
    trace(ctx, loops, 3, boil + 80 + s);
    ctx.lineWidth = 15;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = colour;
    ctx.stroke();
  }
}

function hair(ctx, { head: [x, y], r }, side, boil, colour) {
  const locks = Array.from({ length: 13 }, (_, i) => {
    const angle = Math.PI * (1.02 + (i / 12) * 0.96);
    const far = r * (i % 2 ? 1.34 : 0.86);
    return [x + Math.cos(angle) * far - side * r * 0.05, y + Math.sin(angle) * far];
  });
  trace(ctx, locks, 3, boil + 70);
  ctx.lineWidth = 15;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = colour;
  ctx.stroke();
}
