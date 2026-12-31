// The five faces of the Cartoon character, a blink now and then, and a mouth that speaks.
// Drawn around the chin: x to the right, y up as it gets smaller.
import { COLOURS, line } from './cartoon-ink.js';

const { ink, blush, white } = COLOURS; // the same for everybody
const EYE = 48; // how far each eye is from the middle

// brow: height, slant (up is worried, down is angry) and arch. mouth: half width, smile, and opening when silent.
// lid: how far it covers the eye, and its slant.
const FACES = {
  neutral: { brow: [-115, 0, 7], mouth: [22, 11, 0], cheeks: 0.45 },
  happy: { brow: [-120, 2, 11], mouth: [36, 10, 14], cheeks: 0.9 },
  sad: { brow: [-114, 15, 3], mouth: [22, -13, 0], cheeks: 0.35, lid: [0.2, -9] },
  surprised: { brow: [-126, 2, 11], mouth: [14, 0, 15], cheeks: 0.45 },
  angry: { brow: [-101, -15, -2], mouth: [33, -8, 12], cheeks: 0.9, lid: [0.2, 11] },
};

// 0 for open eyes to 1 for shut. Every fourth time she blinks twice.
export function blinkAt(t) {
  const at = (t % 3.4) - 2.6;
  const shut = (from) => Math.max(0, 1 - Math.abs(at - from - 0.08) / 0.08);
  const twice = Math.floor(t / 3.4) % 4 === 1;
  return Math.min(1, 1.5 * Math.max(shut(0), twice ? shut(0.28) : 0));
}

export function drawFace(ctx, { hair }, { emotion, t, talk, gaze: [gx, gy], lids }) {
  const name = FACES[emotion] ? emotion : 'neutral';
  const face = FACES[name];
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.translate(8 + gx * 7, gy * 3);
  ctx.fillStyle = blush;
  ctx.globalAlpha = face.cheeks;
  for (const s of [-1, 1]) oval(ctx, s * 82, -46, 20, 12);
  ctx.globalAlpha = 1;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * EYE + gx * 4, -80 + gy * 4);
    eye(ctx, name, s, Math.max(blinkAt(t), lids), face.lid, gx, gy);
    ctx.restore();
    brow(ctx, hair, s, face.brow, Math.min(0, gy) * 4);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6;
  ctx.beginPath(); // nose
  ctx.moveTo(4 + gx * 4, -63);
  ctx.quadraticCurveTo(17 + gx * 4, -55, 3 + gx * 4, -52);
  ctx.stroke();
  mouth(ctx, name, face.mouth, talk);
  if (name === 'sad') tear(ctx, t);
  ctx.restore();
}

function oval(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function eye(ctx, name, s, shut, [lid, slant] = [0, 0], gx, gy) {
  ctx.strokeStyle = ctx.fillStyle = ink;
  if (name === 'happy' || shut > 0.9) {
    const bend = name === 'happy' ? -1 : 1; // laughing eyes bend up, a blink bends down
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-19, -bend * 7);
    ctx.quadraticCurveTo(0, bend * 19, 19, -bend * 7);
    ctx.stroke();
    return;
  }
  const wide = name === 'surprised';
  const [rx, ry] = wide ? [24, 28] : [17, 22];
  const low = Math.max(lid, shut);
  const edge = (x) => -ry + 2 * ry * low - (s * slant * x) / 20; // the lower edge of the lid
  ctx.save();
  if (low) {
    ctx.beginPath();
    ctx.moveTo(-40, edge(-40));
    ctx.lineTo(40, edge(40));
    ctx.lineTo(40, 50);
    ctx.lineTo(-40, 50);
    ctx.clip();
  }
  if (wide) {
    ctx.fillStyle = white;
    oval(ctx, 0, 0, rx, ry);
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fillStyle = ink;
    oval(ctx, gx * 7, gy * 7, 10, 10);
    ctx.fillStyle = white;
    oval(ctx, gx * 7 - 3, gy * 7 - 4, 3.5, 3.5);
  } else {
    oval(ctx, 0, 0, rx, ry);
    ctx.fillStyle = white;
    oval(ctx, -4 + gx * 4, -7 + gy * 5 + low * 14, 6.5, 6.5);
    oval(ctx, 7, 10, name === 'sad' ? 5 : 3, name === 'sad' ? 5 : 3);
  }
  ctx.restore();
  if (!low) return;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-20, edge(-20));
  ctx.lineTo(20, edge(20));
  ctx.stroke();
}

function brow(ctx, hair, s, [y, slant, arch], lift) {
  ctx.strokeStyle = hair;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(s * (EYE - 21), y - slant + lift);
  ctx.quadraticCurveTo(s * EYE, y - arch * 2 + lift, s * (EYE + 23), y + slant * 0.7 + lift);
  ctx.stroke();
}

function mouth(ctx, name, [half, smile, silent], talk) {
  const round = name === 'surprised';
  const open = silent + talk * (round ? 8 : 16);
  const y = smile < 0 ? -27 : -35;
  const w = half + talk * (round ? 3 : -3);
  const wide = open > 2;
  const shape = () => {
    ctx.beginPath();
    if (round) return ctx.ellipse(0, y + 8, w, open, 0, 0, Math.PI * 2);
    ctx.moveTo(-w, y);
    ctx.quadraticCurveTo(0, y + smile * (wide ? 1 : 2), w, y);
    if (!wide) return;
    const low = y + smile / 2 + open * 1.45;
    ctx.bezierCurveTo(w * 0.95, low, -w * 0.95, low, -w, y);
  };
  if (wide) {
    ctx.save();
    shape();
    ctx.fillStyle = '#5A1238';
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = blush;
    oval(ctx, 0, y + smile / 2 + open * 1.1 + (round ? 12 : 5), half * 0.7, 9);
    ctx.fillStyle = white;
    if (name === 'happy') ctx.fillRect(-50, y - 20, 100, 31);
    if (name === 'angry') {
      // clenched teeth, which part while she speaks
      ctx.fillRect(-50, y - 20, 100, 23);
      ctx.fillRect(-50, y + 6 + talk * 12, 100, 40);
      ctx.beginPath();
      for (const x of [-12, 0, 12]) {
        ctx.moveTo(x, y - 20);
        ctx.lineTo(x, y + 40);
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }
  shape();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 7;
  ctx.stroke();
}

// One tear that grows, runs down and starts again.
function tear(ctx, t) {
  const k = (t % 2.6) / 2.6;
  const y = -54 + Math.max(0, k - 0.4) * 62;
  const r = Math.min(1, k * 4) * Math.min(1, (1 - k) * 6) * 10;
  if (r < 1) return;
  ctx.beginPath();
  ctx.moveTo(70, y - r * 2);
  ctx.bezierCurveTo(70 + r * 1.6, y, 70 + r, y + r, 70, y + r);
  ctx.bezierCurveTo(70 - r, y + r, 70 - r * 1.6, y, 70, y - r * 2);
  ctx.fillStyle = '#7FD4FF';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = ink;
  ctx.stroke();
}
