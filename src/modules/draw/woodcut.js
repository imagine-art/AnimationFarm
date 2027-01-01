import { body, drawnFace } from './figure.js';

export const PAPER = '#F1E4C6';
export const INK = '#30251F';
export const RUST = '#A4432D';

const path = (ctx, pts, close = false) => {
  ctx.beginPath();
  ctx.moveTo(...pts[0]);
  for (const point of pts.slice(1)) ctx.lineTo(...point);
  if (close) ctx.closePath();
};
function line(ctx, pts, color, width) {
  path(ctx, pts);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
function carved(ctx, pts, color = INK, spacing = 19) {
  path(ctx, pts, true);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const xs = pts.map(([x]) => x),
    ys = pts.map(([, y]) => y);
  const left = Math.min(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  for (let x = left - (bottom - top); x < Math.max(...xs); x += spacing) {
    line(
      ctx,
      [
        [x, top],
        [x + (bottom - top) * 0.72, bottom],
      ],
      PAPER,
      spacing * 0.17,
    );
  }
  ctx.restore();
  path(ctx, pts, true);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.stroke();
}
const oval = (x, y, rx, ry) =>
  Array.from({ length: 32 }, (_, i) => {
    const a = (i * Math.PI) / 16;
    return [x + Math.cos(a) * rx, y + Math.sin(a) * ry];
  });

export function woodcutBg(ctx, name, ground, props) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(-300, -300, 1680, 2520);
  const night = name === 'night';
  const indoors = ['room', 'lab', 'school', 'office'].includes(name);
  const city = ['city', 'street', 'town'].includes(name);
  if (night) {
    ctx.fillStyle = '#D6BD92';
    ctx.fillRect(-300, -300, 1680, ground + 300);
  }
  if (!indoors && !props.some(({ icon }) => icon === (night ? 'moon' : 'sun'))) {
    carved(ctx, oval(820, 690, 112, 112), night ? INK : RUST, 13);
  }
  if (indoors) {
    line(
      ctx,
      [
        [-200, 1230],
        [1280, 1230],
      ],
      INK,
      12,
    );
    if (!props.some(({ at }) => at === 'top')) {
      const window = [
        [115, 580],
        [445, 580],
        [445, 930],
        [115, 930],
      ];
      carved(ctx, window, '#BE9C70', 28);
      line(
        ctx,
        [
          [280, 580],
          [280, 930],
        ],
        INK,
        13,
      );
      line(
        ctx,
        [
          [115, 755],
          [445, 755],
        ],
        INK,
        13,
      );
    }
  } else if (city) {
    for (let i = -1; i < 7; i++) {
      const x = i * 210,
        y = 900 + ((i + 3) % 3) * 95;
      carved(
        ctx,
        [
          [x, y],
          [x + 165, y],
          [x + 165, ground],
          [x, ground],
        ],
        '#A68A65',
        27,
      );
      for (let j = 0; j < 3; j++) {
        ctx.fillStyle = INK;
        ctx.fillRect(x + 38, y + 48 + j * 92, 35, 49);
        ctx.fillRect(x + 100, y + 48 + j * 92, 29, 49);
      }
    }
  } else {
    carved(
      ctx,
      [
        [-300, ground],
        [-300, 1130],
        [40, 930],
        [330, 1160],
        [650, 850],
        [950, 1090],
        [1380, 920],
        [1380, ground],
      ],
      '#B79A72',
      29,
    );
    carved(
      ctx,
      [
        [-300, ground],
        [-300, 1280],
        [190, 1110],
        [510, 1280],
        [880, 1160],
        [1380, 1270],
        [1380, ground],
      ],
      '#907558',
      24,
    );
  }
  carved(
    ctx,
    [
      [-300, ground],
      [1380, ground],
      [1380, 2250],
      [-300, 2250],
    ],
    INK,
    38,
  );
  // Small irregular ink flecks are placed arithmetically, never randomly.
  ctx.fillStyle = '#9A795B';
  for (let i = 0; i < 260; i++) {
    const x = ((i * 367 + 39) % 1470) - 195,
      y = ((i * 613 + 17) % 1800) - 160;
    ctx.fillRect(x, y, 2 + (i % 4), 2);
  }
}

function limb(ctx, a, b, width, color) {
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const dx = (Math.sin(angle) * width) / 2,
    dy = (-Math.cos(angle) * width) / 2;
  carved(
    ctx,
    [
      [a[0] + dx, a[1] + dy],
      [b[0] + dx, b[1] + dy],
      [b[0] - dx, b[1] - dy],
      [a[0] - dx, a[1] - dy],
    ],
    color,
    12,
  );
}
export function woodcutActor(ctx, actor) {
  const { joints: k, face } = body(actor);
  ctx.save();
  for (let i = 0; i < 2; i++) {
    limb(ctx, k.hip, k.kn[i], 60, INK);
    limb(ctx, k.kn[i], k.fo[i], 47, INK);
    carved(ctx, oval(k.fo[i][0] + face.side * 15, k.fo[i][1] - 1, 43, 21));
    limb(ctx, k.sho, k.el[i], 53, RUST);
    limb(ctx, k.el[i], k.ha[i], 42, RUST);
    carved(ctx, oval(...k.ha[i], 25, 25), PAPER);
  }
  limb(ctx, k.hip, k.neck, 126, RUST);
  carved(ctx, oval(...k.head, 83, 91), INK, 11);
  carved(ctx, oval(k.head[0] + face.side * 12, k.head[1] + 9, 61, 69), PAPER);
  drawnFace(ctx, k, face, INK);
  ctx.restore();
}

export function woodcutProp(ctx, paths, scale) {
  for (const { m } of paths) {
    const first = m[0],
      last = m.at(-1);
    if (!first) continue;
    if (m.length > 3 && Math.hypot(first[0] - last[0], first[1] - last[1]) < scale * 2)
      carved(ctx, m, RUST, Math.max(7, scale * 1.3));
    else line(ctx, m.length === 1 ? [first, [first[0] + 0.1, first[1]]] : m, INK, scale * 2.3);
  }
}
