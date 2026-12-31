// The words on a picture slide: the whole line of a scene, in the free place over the pictures.
import { dress } from './caption-style.js';
import { fontOf } from './captions.js';

const WIDEST = 940; // points of 1080
const TOP = 262; // the small row with the number is above it
const BOTTOM = 572; // the pictures of a scene start here
const BOTTOM_3D = 500; // or a little higher, when the camera of a 3D look moves
const GAP = 30; // short words stay near the top, where the captions of the reel are
const LEADING = 1.12;
const SMALLEST = 26;
const ROW = 226; // the small row

// A sentence can be cut where the reader's language allows it. Only a very long word is cut inside.
function pieces(text, measure, widest) {
  const cut = (part, granularity) =>
    [...new Intl.Segmenter(undefined, { granularity }).segment(part)].map(({ segment }) => segment);
  return text
    .split(/(?<=\s)/)
    .flatMap((word) => (measure(word.trim()) > widest ? cut(word, 'word') : word))
    .flatMap((word) => (measure(word.trim()) > widest ? cut(word, 'grapheme') : word));
}

export function wrapWords(text, measure, widest = WIDEST) {
  const lines = [''];
  for (const piece of pieces(text.replace(/\s+/g, ' ').trim(), measure, widest)) {
    const longer = lines.at(-1) + piece;
    // A comma or a full stop never starts a line.
    if (lines.at(-1) && measure(longer.trim()) > widest && !/^[\p{Pe}\p{Pf}\p{Po}]+\s*$/u.test(piece))
      lines.push(piece);
    else lines[lines.length - 1] = longer;
  }
  return lines.map((line) => line.trim());
}

// The same number of lines, about equally long, so that no word stands alone on the last one.
function even(text, lines, measure) {
  let best = lines;
  for (let widest = WIDEST - 20; widest > WIDEST / 2; widest -= 20) {
    const next = wrapWords(text, measure, widest);
    if (next.length > lines.length) break;
    best = next;
  }
  return best;
}

// The biggest letters with which the whole text fits. measureAt(size) answers a function that measures a text.
export function fitWords(text, biggest, measureAt, space = BOTTOM - TOP) {
  let size = biggest;
  for (;;) {
    const lines = wrapWords(text, measureAt(size));
    const fits = lines.length * size * LEADING <= space && Math.max(...lines.map(measureAt(size))) <= WIDEST;
    if (fits || size <= SMALLEST) return { size, lines: even(text, lines, measureAt(size)) };
    size = Math.max(SMALLEST, size - 4);
  }
}

// words, numbers: whether they are on the slides. The closing line of the reel is on the last one, unless it is off.
export function slideWords(ctx, S, style, { scene, number, of, words, numbers, endLine, credit }) {
  const { outline, text: colour, size: biggest } = dress(style);
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.fillStyle = colour;
  ctx.strokeStyle = outline || style.bg;
  const write = (text, x, y, width) => {
    ctx.lineWidth = width;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  };
  if (words) {
    const space = (S === 'toy' || S === 'clay' ? BOTTOM_3D : BOTTOM) - TOP;
    const measureAt = (size) => {
      ctx.font = fontOf(style, size);
      return (text) => ctx.measureText(text).width;
    };
    const { size, lines } = fitWords(scene.line, biggest, measureAt, space);
    ctx.font = fontOf(style, size);
    ctx.textAlign = 'center';
    ctx.direction =
      /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(scene.line)
        ? 'rtl'
        : 'ltr';
    const step = size * LEADING;
    const first = TOP + Math.min(GAP, (space - lines.length * step) / 2) + size * 0.86;
    lines.forEach((line, i) => write(line, 540, first + i * step, size * 0.22));
  }
  ctx.direction = 'ltr';
  ctx.font = fontOf(style, S === 'pixel' ? 28 : 36);
  if (numbers) {
    ctx.textAlign = 'right';
    write(`${number}/${of}`, 1010, ROW, 10);
  }
  if (endLine && number === of) {
    ctx.textAlign = 'left';
    write(credit, 70, ROW, 10);
  }
  ctx.restore();
}
