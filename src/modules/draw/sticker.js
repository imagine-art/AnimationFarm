// The person's own photo or logo, cut out along its edge like a sticker. The border keeps it apart from any background.
// own: { image, light }, where a light picture gets a dark border.

// The borders of each flat look, from the outside in: [share of the longest side, colour]
const rims = (dark, card, wide = 0.07, narrow = 0.042) => ({
  usual: [
    [wide, dark],
    [narrow, card],
  ],
  light: [
    [wide, card],
    [narrow, dark],
  ],
});
const RIMS = {
  paper: { usual: [[0.05, '#FFF6E3']], light: [[0.05, '#23306B']] },
  woodcut: rims('#30251F', '#F1E4C6'),
  cartoon: rims('#16151A', '#FFFFFF'),
  stickman: rims('#191919', '#FCF8ED', 0.06, 0.035),
  chalk: { ...rims('#28483C', '#F4F1E6'), usual: [[0.05, '#F4F1E6']] },
  pixel: rims('#131630', '#FFF7D9', 0.1, 0.055), // a border is at least one large pixel wide
};

const sheet = (width, height) => {
  const canvas = new OffscreenCanvas(width, height);
  return [canvas, canvas.getContext('2d')];
};

// The same shape in one colour.
export function solid(image, colour) {
  const [canvas, ctx] = sheet(image.width, image.height);
  ctx.drawImage(image, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

// Makes a shape wider on all sides. Each step is at most as long as the shape has grown, so thin lines leave no gaps.
function widen(shape, by) {
  let grown = 0;
  while (grown < by) {
    const step = Math.min(grown + 1, by - grown);
    const [next, ctx] = sheet(shape.width, shape.height);
    ctx.drawImage(shape, 0, 0);
    for (let i = 0; i < 8; i++)
      ctx.drawImage(shape, Math.cos((i * Math.PI) / 4) * step, Math.sin((i * Math.PI) / 4) * step);
    shape = next;
    grown += step;
  }
  return shape;
}

// The picture with its borders, on a canvas that has room for them.
export function cutOut({ image }, borders) {
  const long = Math.max(image.width, image.height);
  const room = Math.ceil(long * borders[0][0]) + 1;
  const place = (what) => {
    const [canvas, ctx] = sheet(image.width + 2 * room, image.height + 2 * room);
    ctx.drawImage(what, room, room);
    return canvas;
  };
  const made = place(image);
  const ctx = made.getContext('2d');
  ctx.globalCompositeOperation = 'destination-over'; // the inner border first, then each one behind it
  for (const [share, colour] of borders.toReversed())
    ctx.drawImage(widen(place(solid(image, colour)), long * share), 0, 0);
  return made;
}

const cache = new Map();
// size: the longest side, borders included. shown: 0 to 1, from the top down, as if somebody draws it.
export function drawSticker(ctx, look, name, own, { x, y, size, turn, shown }) {
  const key = `${look}/${name}`;
  if (!cache.has(key)) cache.set(key, cutOut(own, RIMS[look][own.light ? 'light' : 'usual']));
  const picture = cache.get(key);
  const scale = size / Math.max(picture.width, picture.height);
  const [w, h] = [picture.width * scale, picture.height * scale];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  if (shown < 1) {
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h * shown);
    ctx.clip();
  }
  if (look === 'paper') {
    ctx.shadowColor = 'rgba(20,25,60,.4)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 8;
    ctx.shadowOffsetY = 12;
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, -w / 2, -h / 2, w, h);
  ctx.restore();
}
