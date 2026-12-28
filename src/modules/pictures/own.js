// The person's own picture, such as a photo or a logo. It stays in this tab and is never sent anywhere.
// addOwnPicture  In: File   Out: its name, such as 'own-1'. Fails with PICTURE_TOO_BIG or PICTURE_UNREADABLE
// ownPicture     In: that name   Out: { image, light, title }, or undefined
//   image: a canvas without the empty edges. light: true for a pale logo, which needs something dark behind it.

const BIGGEST = 25 * 1024 * 1024; // bytes
const MOST = 120_000_000; // pixels. Opening more than that can fill the memory of a phone
const WORK = 1536; // pixels on the longest side while the empty edges are cut off
const SIDE = 768; // pixels on the longest side that are kept. No look draws a picture larger than that
const PREFIX = 'own-';

const own = new Map();
const fail = (code) => Object.assign(new Error(code), { code });

export const ownPicture = (name) => own.get(name);
export const ownPictures = () => [...own.keys()];
export const ownPictureFile = (name) => own.get(name)?.file;
export const isOwnName = (name) => name.startsWith(PREFIX);

function nextName() {
  let index = 1;
  while (own.has(`${PREFIX}${index}`)) index++;
  return `${PREFIX}${index}`;
}

export async function addOwnPicture(file) {
  if (file.size > BIGGEST) throw fail('PICTURE_TOO_BIG');
  const cut = await open(file);
  const name = nextName();
  own.set(name, { ...cut, title: file.name, file });
  return name;
}

export async function restoreOwnPicture(name, file) {
  if (!/^own-[1-9]\d*$/.test(name) || own.has(name)) return false;
  if (file.size > BIGGEST) throw fail('PICTURE_TOO_BIG');
  const cut = await open(file);
  own.set(name, { ...cut, title: file.name, file });
  return true;
}

async function open(file) {
  const drawn = file.type === 'image/svg+xml';
  const url = URL.createObjectURL(drawn ? await sized(file) : file);
  try {
    const picture = new Image(); // unlike other ways it also opens an SVG, and it turns a photo the right way up
    picture.src = url;
    await picture.decode();
    const { naturalWidth: width, naturalHeight: height } = picture;
    if (width * height > MOST) throw fail('PICTURE_TOO_BIG');
    const whole = scaled(picture, { x: 0, y: 0, width, height }, WORK, drawn); // a drawing is sharp at any size
    // Reading the pixels also refuses a picture that would make the whole reel impossible to save.
    const seen = measure(whole.getContext('2d').getImageData(0, 0, whole.width, whole.height));
    if (!seen) throw fail('PICTURE_UNREADABLE');
    return { image: scaled(whole, seen.box, SIDE), light: seen.light };
  } catch (error) {
    throw error.code === 'PICTURE_TOO_BIG' ? error : fail('PICTURE_UNREADABLE');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Many logos say only how their parts relate to each other. Browsers do not agree on how large such an SVG is.
async function sized(file) {
  const page = new DOMParser().parseFromString(await file.text(), file.type);
  const { width, height } = page.documentElement.viewBox?.baseVal ?? {};
  if (!width || !height) return file;
  page.documentElement.setAttribute('width', width);
  page.documentElement.setAttribute('height', height);
  return new Blob([new XMLSerializer().serializeToString(page)], { type: file.type });
}

function scaled(source, box, side, larger = false) {
  const size = fit(box, side, larger);
  const canvas = new OffscreenCanvas(size.width, size.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, size.width, size.height);
  return canvas;
}

// ---------- plain numbers from here on, so that Node can test it ----------

// The same shape with its longest side at most `side`. Small ones stay small, unless they may become larger.
export function fit({ width, height }, side, larger = false) {
  const k = side / Math.max(width, height);
  const scale = larger ? k : Math.min(1, k);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const SEEN = 8; // alpha. Less than this is only the dust around a shadow
const PALE = 190; // of 255
const CLEAR = 0.02; // the share of see-through pixels that makes a picture a logo and not a photo

// In: { data, width, height } as a canvas gives them. Out: where the picture is, and whether it is a pale logo.
// Null when there is nothing to see.
export function measure({ data, width, height }) {
  let [left, top, right, bottom] = [width, height, -1, -1];
  let [weight, sum, clear] = [0, 0, 0];
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i += 4) {
      const alpha = data[i + 3];
      if (alpha < 128) clear++;
      if (alpha < SEEN) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
      weight += alpha;
      sum += alpha * (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    }
  if (right < 0) return null;
  return {
    box: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 },
    light: clear > width * height * CLEAR && sum / weight > PALE,
  };
}
