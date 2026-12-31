// The head of the Cartoon character without the face: a wide head, a fringe, and a bun with a pencil through it.
import { COLOURS, both, line } from './cartoon-ink.js';

const { ink, yellow, white, blush } = COLOURS; // the same for everybody
const D = Math.PI / 180;

export function drawHead(ctx, { hair, hairLight, skin, curly }, t, emotion, hop) {
  if (!curly) bun(ctx, { hair, hairLight }, t, emotion, hop);
  ctx.beginPath(); // ear
  ctx.ellipse(-131, -60, 21, 25, 0, 0, Math.PI * 2);
  both(ctx, skin);
  ctx.beginPath();
  ctx.arc(-134, -58, 9, 1.6, 5);
  line(ctx, blush, 5);
  // a head like a loaf of bread, with full cheeks
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.bezierCurveTo(74, 8, 124, -12, 127, -66);
  ctx.bezierCurveTo(130, -130, 100, -200, 0, -202);
  ctx.bezierCurveTo(-100, -200, -130, -130, -127, -66);
  ctx.bezierCurveTo(-124, -12, -74, 8, 0, 6);
  ctx.closePath();
  both(ctx, skin);
  if (curly) return curls(ctx, { hair, hairLight }, t);
  // the fringe sweeps back from the parting, down to one side
  ctx.beginPath();
  ctx.moveTo(-124, -76);
  ctx.bezierCurveTo(-154, -150, -108, -224, 0, -226);
  ctx.bezierCurveTo(108, -226, 152, -150, 132, -74);
  ctx.quadraticCurveTo(116, -100, 108, -134);
  ctx.quadraticCurveTo(90, -160, 66, -178);
  ctx.bezierCurveTo(40, -146, -30, -138, -92, -150);
  ctx.quadraticCurveTo(-108, -130, -106, -92);
  ctx.quadraticCurveTo(-112, -72, -124, -76);
  ctx.closePath();
  both(ctx, hair);
  // shine
  ctx.beginPath();
  ctx.moveTo(-96, -174);
  ctx.quadraticCurveTo(-62, -201, -10, -205);
  line(ctx, hairLight, 11);
}

// Short curls, from one ear over the top to the other. They bounce a little.
const CURLS = [
  [-124, -92, 30],
  [-122, -140, 36],
  [-94, -184, 40],
  [-46, -212, 43],
  [8, -218, 44],
  [60, -208, 42],
  [102, -178, 37],
  [124, -136, 30],
];
const LOCKS = [
  [-84, -160, 30],
  [-34, -172, 34],
  [20, -176, 34],
  [70, -164, 28],
];
function curls(ctx, { hair, hairLight }, t) {
  const all = (more, colour) => {
    ctx.fillStyle = colour;
    for (const [i, [x, y, r]] of [...CURLS, ...LOCKS].entries()) {
      ctx.beginPath();
      ctx.arc(x, y + Math.sin(t * 2.2 + i) * 1.5, r + more, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  all(8, ink); // the outline goes round all of them together
  all(0, hair);
  for (const [x, y, r] of [CURLS[2], CURLS[3], CURLS[5], LOCKS[1]]) {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.55, 3.5, 5.4);
    line(ctx, hairLight, 9);
  }
}

// The bun and the pencil. They swing a little after the head, and jump when she is surprised.
function bun(ctx, { hair, hairLight }, t, emotion, hop) {
  ctx.save();
  ctx.translate(-16, -212);
  ctx.rotate((Math.sin(t * 1.9 - 0.7) * 2.5 - hop * 0.06) * D);
  if (emotion === 'surprised') ctx.translate(0, -8);
  ctx.save();
  ctx.translate(0, -40);
  ctx.rotate(-24 * D);
  pencil(ctx);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(-34, 0);
  ctx.bezierCurveTo(-82, -20, -66, -76, -32, -76);
  ctx.bezierCurveTo(-16, -100, 26, -98, 36, -74);
  ctx.bezierCurveTo(72, -70, 78, -18, 34, 0);
  ctx.closePath();
  both(ctx, hair);
  ctx.beginPath();
  ctx.moveTo(-34, -40);
  ctx.quadraticCurveTo(-4, -66, 30, -44);
  ctx.moveTo(-14, -22);
  ctx.quadraticCurveTo(6, -36, 24, -22);
  line(ctx, hairLight, 9);
  ctx.restore();
}
function pencil(ctx) {
  const part = (from, to, colour) => {
    ctx.beginPath();
    ctx.rect(from, -14, to - from, 28);
    both(ctx, colour, 8);
  };
  part(106, 128, blush);
  part(92, 106, white);
  part(-90, 92, yellow);
  const tip = (from, colour) => {
    ctx.beginPath();
    ctx.moveTo(from, ((from + 130) * -14) / 40);
    ctx.lineTo(-130, 0);
    ctx.lineTo(from, ((from + 130) * 14) / 40);
    ctx.closePath();
    both(ctx, colour, 8);
  };
  tip(-90, '#FFE3B8');
  tip(-116, ink);
}
