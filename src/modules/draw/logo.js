// The person's own logo in a corner of the whole reel, over the picture and clear of the captions and the closing line.
// own: { image, light, position, size }, where a light logo gets a dark glow. The same input always gives the same pixels.
import { LEFT, RIGHT } from './safe.js';

export const LOGO_CHOICES = {
  position: ['top-right', 'top-left', 'bottom-right', 'bottom-left'],
  size: ['normal', 'small', 'large'],
};
const SIZES = { small: [180, 64], normal: [270, 96], large: [390, 130] }; // the most it may be wide and high
const AWAY = 4000; // points, further than any logo is wide
const GLOW = 12; // points around the logo. It stays readable on a background of its own colour
// From where to where a logo may stand. The captions at the top start at 200, and the closing line ends at 1602.
const ABOVE = [56, 186];
const BELOW = [1620, 1750];
const LOWEST = [1812, 1902]; // under the captions, when they stand at the bottom

// Where a logo goes. In: its shape, the choices, and the captions as the person chose them. Out: { x, y, width, height }
export function logoBox(image, { position, size }, captions) {
  const [from, to] = position.startsWith('top') ? ABOVE : captions?.position === 'bottom' ? LOWEST : BELOW;
  const [wide, high] = SIZES[size];
  const scale = Math.min(wide / image.width, Math.min(high, to - from) / image.height);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const x = position.endsWith('left') ? LEFT : RIGHT - width;
  return { x, y: Math.round((from + to - height) / 2), width, height };
}

// The logo with its glow in its final size. Making it once keeps the player and the saved video fast.
const made = new WeakMap();
function glowing({ image, light }, width, height) {
  const key = `${width}x${height}`;
  if (made.get(image)?.key === key) return made.get(image).canvas;
  const canvas = new OffscreenCanvas(width + 2 * GLOW, height + 2 * GLOW);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  const put = (away = 0) => ctx.drawImage(image, GLOW - away, GLOW, width, height);
  const [near, far] = light ? ['rgba(0,0,0,.8)', 'rgba(255,255,255,.4)'] : ['rgba(255,255,255,.8)', 'rgba(0,0,0,.4)'];
  // The outer glow helps a logo with both dark and pale parts. Only the glow lands here, the logo itself is far outside.
  ctx.shadowOffsetX = AWAY;
  for (const [colour, blur, times] of [
    [far, GLOW, 1],
    [near, GLOW / 2, 3],
  ]) {
    ctx.shadowColor = colour;
    ctx.shadowBlur = blur;
    for (let i = 0; i < times; i++) put(AWAY);
  }
  // A see-through logo shows the reel behind it and not its own glow. Then the logo itself, once, so it stays see-through.
  ctx.shadowColor = 'transparent';
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 6; i++) put();
  ctx.globalCompositeOperation = 'source-over';
  put();
  made.set(image, { key, canvas });
  return canvas;
}

export function drawLogo(ctx, own, captions) {
  const { x, y, width, height } = logoBox(own.image, own, captions);
  ctx.drawImage(glowing(own, width, height), x - GLOW, y - GLOW);
}
