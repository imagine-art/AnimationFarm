// The Cartoon character: a girl who writes. A pencil holds her hair up, and her hoodie is too big.
// In:  a canvas, a pose from cartoon-poses.js, the face, and where her feet are. speaker 1 is her friend
// Out: pixels. She is 630 points high and faces right. The same input always gives the same picture.
import { drawFace } from './cartoon-face.js';
import { drawHead } from './cartoon-head.js';
import { INK, both, coloursOf, line } from './cartoon-ink.js';

const HIP = -150;
const NECK = -304;
const SHOULDER = [60, -280];
const D = Math.PI / 180;

export function drawCharacter(ctx, { x, ground, dir, pose, emotion, t, talk, speaker }) {
  const colours = coloursOf(speaker);
  const { hop, low, lean, head, arms, hands, over, feet, shoulders, turn } = pose;
  ctx.save();
  ctx.translate(x, ground);
  ctx.scale(dir, 1);
  ctx.lineCap = ctx.lineJoin = 'round';
  shadow(ctx, colours, hop);
  ctx.translate(0, -hop);
  for (const i of [0, 1]) leg(ctx, colours, 36 * (i ? 1 : -1) * (1 - turn), low, feet[i]);
  ctx.translate(0, HIP + low);
  ctx.rotate(lean * D);
  ctx.translate(0, -HIP);
  const armsAt = (layer) => {
    for (const i of [0, 1])
      if (over[i] === layer)
        arm(ctx, colours, i, arms[i], hands[i], [SHOULDER[0] * (1 - turn), SHOULDER[1] - shoulders], layer);
  };
  armsAt(0);
  body(ctx, colours, shoulders, t);
  armsAt(1);
  collar(ctx, colours, shoulders);
  ctx.save();
  ctx.translate(head[0], -318 + head[1] - talk * 3);
  ctx.rotate(head[2] * D);
  drawHead(ctx, colours, t, emotion, hop);
  drawFace(ctx, colours, { emotion, t, talk, gaze: pose.gaze, lids: pose.lids });
  ctx.restore();
  armsAt(2);
  ctx.restore();
}

function shadow(ctx, { ink }, hop) {
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(0, 0, 130 - hop * 0.6, 15 - hop * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function leg(ctx, { ink, hair, yellow, white }, x, low, [fx, up, tilt]) {
  // the shoe tilts around its toes, and the ankle goes with it
  const toes = fx + 40;
  const [sin, cos] = [Math.sin(tilt * D), Math.cos(tilt * D)];
  const ankle = [toes - 48 * cos + 36 * sin, -up - 48 * sin - 36 * cos];
  const hip = [x, HIP + low - 8];
  const bend = 10 + low * 0.9 + up * 0.7;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(...hip);
    ctx.quadraticCurveTo((hip[0] + ankle[0]) / 2 + bend, (hip[1] + ankle[1]) / 2, ...ankle);
  };
  path();
  line(ctx, ink, 32 + INK * 2);
  path();
  line(ctx, hair, 32);
  // shoe: yellow, with a white sole that stands on the ground
  ctx.save();
  ctx.translate(toes, -up);
  ctx.rotate(tilt * D);
  ctx.translate(-40, 0);
  ctx.beginPath();
  ctx.moveTo(-36, -8);
  ctx.bezierCurveTo(-40, -46, -26, -54, -2, -52);
  ctx.bezierCurveTo(8, -36, 42, -40, 44, -8);
  ctx.closePath();
  both(ctx, yellow);
  ctx.beginPath();
  ctx.roundRect(-40, -16, 86, 16 - INK / 2, 7);
  both(ctx, white, 7);
  ctx.restore();
}

function body(ctx, { ink, hoodie, hoodieDark }, shoulders, t) {
  const y = NECK - shoulders * 0.5;
  // the hood, lying behind the neck
  ctx.beginPath();
  ctx.ellipse(-4, y - 4, 92, 34, 0, 0, Math.PI * 2);
  both(ctx, hoodieDark);
  const wide = 1 + Math.sin(t * 2.6) * 0.008; // breathing
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(-56, y);
    ctx.bezierCurveTo(-92, y + 8, -100 * wide, -200, -98, -152);
    ctx.quadraticCurveTo(-98, -128, -76, -128);
    ctx.lineTo(76, -128);
    ctx.quadraticCurveTo(98, -128, 98, -152);
    ctx.bezierCurveTo(100 * wide, -200, 92, y + 8, 56, y);
    ctx.quadraticCurveTo(0, y - 16, -56, y);
    ctx.closePath();
  };
  shape();
  ctx.fillStyle = hoodie;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = hoodieDark;
  ctx.fillRect(-110, -152, 220, 30);
  ctx.restore();
  // pocket
  ctx.beginPath();
  ctx.moveTo(-34, -214);
  ctx.lineTo(50, -214);
  ctx.lineTo(70, -164);
  ctx.lineTo(-54, -164);
  ctx.closePath();
  ctx.fillStyle = hoodieDark;
  ctx.fill();
  shape();
  line(ctx, ink, INK);
}

// The shadow of the head and the two strings of the hood.
function collar(ctx, { hoodieDark, white }, shoulders) {
  const y = NECK - shoulders * 0.5;
  ctx.fillStyle = hoodieDark;
  ctx.beginPath();
  ctx.ellipse(4, y - 2, 50, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [x, end] of [
    [-14, -242],
    [22, -234],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.quadraticCurveTo(x - 3, y + 30, x + 2, end);
    line(ctx, white, 7);
  }
}

function arm(ctx, colours, i, [ex, ey, hx, hy], hand, [sx, sy], layer) {
  const { ink, hoodie, hoodieDark } = colours;
  const s = i ? 1 : -1;
  const from = [s * sx, sy];
  // the curve goes nearly through the elbow
  const c = [ex * 1.5 - (from[0] + hx) * 0.25, ey * 1.5 - (from[1] + hy) * 0.25];
  const angle = Math.atan2(hy - c[1], hx - c[0]);
  const back = (n) => [hx - Math.cos(angle) * n, hy - Math.sin(angle) * n];
  handShape(ctx, colours, hx, hy, angle, hand, s);
  const sleeve = () => {
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.quadraticCurveTo(...c, ...back(56));
  };
  sleeve();
  line(ctx, ink, 46 + INK * 2);
  sleeve();
  line(ctx, hoodie, 46);
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);
  ctx.beginPath(); // cuff
  ctx.roundRect(-42, -27, 25, 54, 8);
  both(ctx, hoodieDark);
  ctx.restore();
  if (layer) {
    // the sleeve grows out of the shoulder, without a line between them
    ctx.beginPath();
    ctx.moveTo(from[0], from[1] + 3);
    ctx.lineTo(from[0] - s * 14, from[1] + 6);
    line(ctx, hoodie, 42);
  }
}

// Fingers are [direction, length, width] around the middle of the palm. The last one is the thumb.
const HANDS = {
  rest: [
    [-4, 16, 34],
    [66, 27, 14],
  ],
  fist: [
    [0, 9, 38],
    [70, 24, 15],
  ],
  open: [
    [-32, 32, 15],
    [-4, 37, 15],
    [24, 33, 15],
    [82, 30, 15],
  ],
  point: [
    [0, 46, 16],
    [40, 14, 22],
    [80, 22, 15],
  ],
  chin: [
    [-10, 14, 26],
    [20, 14, 26],
    [-50, 34, 15],
  ],
  palm: [
    [-108, 34, 15],
    [-84, 37, 15],
    [-60, 33, 15],
    [-140, 26, 15],
  ],
};
function handShape(ctx, { ink, skin }, x, y, angle, kind, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, s);
  const all = (more, colour) => {
    ctx.strokeStyle = ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(0, 0, 19 + more, 0, Math.PI * 2);
    ctx.fill();
    for (const [turn, long, wide] of [[180, 26, 26], ...HANDS[kind]]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(turn * D) * long, Math.sin(turn * D) * long);
      ctx.lineWidth = wide + more * 2;
      ctx.stroke();
    }
  };
  all(8, ink);
  all(0, skin);
  ctx.restore();
}
