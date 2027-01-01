// The words on the picture. Up to five at a time on at most two lines, and the spoken one is lit.
// Languages that run from right to left do so here too.
import { dress } from './caption-style.js';

const WIDEST = 800; // points of 1080. With the outline and the little jump this stays between 60 and 960
const MOST_WORDS = 5;
const TOP = 380;
const BOTTOM = 1580; // under the feet of the characters
const AROUND = 34; // from the words to the edge of their box
// Our caption fonts know Latin letters only. For the rest, the first one of these that the computer has.
const OTHERS =
  '"Noto Sans Arabic", "Geeza Pro", "Noto Sans Devanagari", "Kohinoor Devanagari", "Segoe UI", "Nirmala UI", system-ui, sans-serif';
export const fontOf = (style, size) => `${style.font === 'Gabarito' ? 800 : 400} ${size}px "${style.font}", ${OTHERS}`;

const FROM_RIGHT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
// true for right to left, false for left to right, undefined for numbers and marks
function isRtl(text) {
  const letter = text.match(/\p{L}/u)?.[0];
  return letter && FROM_RIGHT.test(letter);
}

// The words of one line as they stand from left to right. Words in the other direction keep their own order.
function inOrder(words, rtl) {
  const runs = [];
  words.forEach((word, i) => {
    let own = isRtl(word.text);
    // A number belongs to the words before it, and a mark to the words on both sides.
    if (own === undefined && runs.at(-1)?.rtl === !rtl) {
      const next = words.slice(i + 1).find((w) => isRtl(w.text) !== undefined);
      if (/\p{N}/u.test(word.text) || (next && isRtl(next.text) === !rtl)) own = !rtl;
    }
    own ??= rtl;
    if (runs.at(-1)?.rtl !== own) runs.push({ rtl: own, words: [] });
    runs.at(-1).words.push(word);
  });
  const placed = runs.map((run) => {
    // Only between two words of the other language does a mark follow that language.
    const list = run.words.map((w, i) => ({ ...w, rtl: run.rtl !== rtl && i < run.words.length - 1 ? run.rtl : rtl }));
    return run.rtl ? list.reverse() : list;
  });
  return (rtl ? placed.reverse() : placed).flat();
}

// Cuts a word that is far too wide, such as a web address or a Chinese sentence. Each piece gets its share of the time.
function pieces(word, measure) {
  if (measure(word.text) <= WIDEST * 1.6) return [word];
  const cut = (text, granularity) =>
    [...new Intl.Segmenter(undefined, { granularity }).segment(text)].map((s) => s.segment);
  const parts = [];
  for (const piece of cut(word.text, 'word').flatMap((w) => (measure(w) > WIDEST / 2 ? cut(w, 'grapheme') : w))) {
    const joined = (parts.at(-1) ?? '') + piece;
    if (parts.length && measure(joined) <= WIDEST / 2) parts[parts.length - 1] = joined;
    else parts.push(piece);
  }
  const step = (word.end - word.start) / parts.length;
  return parts.map((text, i) => ({
    text,
    start: word.start + i * step,
    end: word.start + (i + 1) * step,
    glued: i > 0,
  }));
}

// Puts words on lines. When it takes two, they are about equally long.
function wrap(words, space, lastTry) {
  const width = (list) => list.reduce((sum, w, i) => sum + w.width + (i && !w.glued ? space : 0), 0);
  const lines = [[]];
  for (const word of words) {
    if (lines.at(-1).length && width([...lines.at(-1), word]) > WIDEST) lines.push([]);
    lines.at(-1).push(word);
  }
  if (lines.length === 1 || (lines.length > 2 && !lastTry))
    return lines.map((list) => ({ words: list, width: width(list) }));
  const widest = (at) => Math.max(width(words.slice(0, at)), width(words.slice(at)));
  let best = lines[0].length;
  for (let at = 1; at < words.length; at++) if (widest(at) < widest(best)) best = at;
  return [words.slice(0, best), words.slice(best)].map((list) => ({ words: list, width: width(list) }));
}

// In:  { words, local, measure, grow, single }. local: seconds from the start of the scene. measure(text) => width.
//      grow: how much bigger the spoken word gets. single: show nothing but that word
// Out: { lines: [{ width, words: [{ text, width, start, rtl, hot, glued }] }], space, scale }, from left to right
export function groupOf({ words, local, measure, space = measure(' ') * 1.2, grow = 0, single }) {
  const every = words.flatMap((w) => pieces(w, measure)).map((w) => ({ ...w, width: measure(w.text) }));
  const spoken = every.find((w) => local < w.end) ?? every.at(-1);
  const all = single ? [spoken] : every;
  const rtl = isRtl(all.find((w) => isRtl(w.text) !== undefined)?.text ?? '') ?? false;
  // Split long lines into smaller groups. Once another split would leave a word alone, shrink the type.
  const mostGroups = Math.max(1, Math.floor(all.length / 2));
  let groups;
  for (let count = Math.ceil(all.length / MOST_WORDS); count <= mostGroups; count++) {
    const from = (i) => Math.ceil((i * all.length) / count);
    groups = Array.from({ length: count }, (_, i) =>
      wrap(all.slice(from(i), from(i + 1)), space, count === mostGroups),
    );
    if (groups.every((lines) => lines.length <= 2)) break;
  }
  const lines = groups.find((g) => g.some((l) => l.words.includes(spoken)));
  return {
    space,
    scale: Math.min(1, WIDEST / Math.max(...lines.map((l) => room(l, grow)))),
    lines: lines.map((l) => ({
      ...l,
      words: inOrder(
        l.words.map((w) => ({ ...w, hot: w === spoken })),
        rtl,
      ),
    })),
  };
}

// The width of a line while its widest word is the big one. The others are narrower, so nothing has to move.
const room = (line, grow) => line.width + grow * Math.max(...line.words.map((w) => w.width));

// choice: what the person chose for the captions. See caption-style.js. Without it they follow the look
export function captions(ctx, S, style, said, local, choice, onBounds) {
  if (!said?.length) return;
  const how = dress(style, choice);
  const words = how.capitals ? said.map((w) => ({ ...w, text: w.text.toUpperCase() })) : said;
  ctx.save();
  ctx.font = fontOf(style, how.size);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  const measure = (text) => ctx.measureText(text).width;
  const { lines, scale, space } = groupOf({
    words,
    local,
    measure,
    space: measure(' ') * (S === 'pixel' ? 0.7 : 1.2) * (how.marker ? 1.4 : 1),
    grow: how.grow,
    single: how.single,
  });
  const size = how.size * scale;
  ctx.font = fontOf(style, size);
  // Bigger letters at the top grow upwards, so that two lines stay clear of the pictures.
  let y = how.bottom ? BOTTOM : TOP - Math.max(0, how.size - style.capSize) * 1.14;
  const rows = lines.map((line, i) => {
    if (i) y += Math.max(size * 1.14, below(ctx, lines[i - 1]) + above(ctx, line) + 14);
    return y;
  });
  if (how.box) {
    const top = rows[0] - Math.max(size * 0.74, above(ctx, lines[0])) - AROUND;
    const end = rows.at(-1) + Math.max(size * 0.22, below(ctx, lines.at(-1))) + AROUND;
    const half = (Math.max(...lines.map((line) => room(line, how.grow))) * scale) / 2 + AROUND;
    ctx.fillStyle = how.box;
    ctx.beginPath();
    ctx.roundRect(540 - half, top, 2 * half, end - top, S === 'pixel' ? 0 : 28);
    onBounds?.({ left: 540 - half, right: 540 + half, top, bottom: end });
    ctx.fill();
  }
  lines.forEach((line, i) => {
    const lit = line.words.find((word) => word.hot);
    const extra = lit ? lit.width * (bigger(S, how, lit, local) - 1) : 0;
    let x = 540 - ((line.width + extra) * scale) / 2;
    line.words.forEach((word, n) => {
      // Pieces of one word stand together, whichever of them comes first from the left.
      const together = word.glued || line.words[n - 1]?.glued;
      if (n && !(together && (word.rtl ? line.words[n - 1].glued : word.glued))) x += space * scale;
      const width = word.width * scale * (word.hot ? bigger(S, how, word, local) : 1);
      write(ctx, S, how, word, x + width / 2, rows[i], size, local, onBounds);
      x += width;
    });
  });
  ctx.restore();
}
const below = (ctx, line) => Math.max(...line.words.map((w) => ctx.measureText(w.text).actualBoundingBoxDescent));
const above = (ctx, line) => Math.max(...line.words.map((w) => ctx.measureText(w.text).actualBoundingBoxAscent));

// The size of the spoken word with the effect that lets it grow. Big pixels take one step instead of many.
function bigger(S, how, word, local) {
  const done = S === 'pixel' ? 1 : Math.min(1, Math.max(0, (local - word.start) / 0.12));
  return 1 + how.grow * done;
}

function write(ctx, S, how, word, x, y, size, local, onBounds) {
  // the spoken word jumps up a little
  const jump = Math.sin(Math.min(1, Math.max(0, (local - word.start) / 0.22)) * Math.PI);
  let pop = word.hot && S !== 'pixel' && !how.marker ? 1 + 0.1 * jump : 1;
  if (word.hot && how.grow) pop = bigger(S, how, word, local);
  ctx.save();
  ctx.direction = word.rtl ? 'rtl' : 'ltr';
  ctx.translate(x, y - size * 0.3);
  ctx.scale(pop, pop);
  if (onBounds) {
    const m = ctx.measureText(word.text);
    const up = m.actualBoundingBoxAscent ?? size,
      down = m.actualBoundingBoxDescent ?? size * 0.25;
    const pad = how.outline ? (S === 'pixel' ? 11 : 10) : 0;
    const marker = word.hot && how.marker;
    const left = marker
      ? Math.max(m.actualBoundingBoxLeft ?? 0, m.width / 2 + 16)
      : (m.actualBoundingBoxLeft ?? m.width / 2) + pad;
    const right = marker
      ? Math.max(m.actualBoundingBoxRight ?? 0, m.width / 2 + 16)
      : (m.actualBoundingBoxRight ?? m.width / 2) + pad;
    const top = marker ? Math.max(size * 0.78, up + 6) : up + pad;
    const bottom = marker ? Math.max(size * 0.25, down + 6) : down + pad;
    const baseline = y - size * 0.3 + size * 0.3 * pop;
    onBounds({
      left: x - left * pop,
      right: x + right * pop,
      top: baseline - top * pop,
      bottom: baseline + bottom * pop,
    });
  }
  if (word.hot && how.marker) {
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down, width } = ctx.measureText(word.text);
    const top = size * 0.3 - Math.max(size * 0.78, up + 6);
    const end = size * 0.3 + Math.max(size * 0.25, down + 6);
    ctx.fillStyle = how.marker;
    ctx.beginPath();
    ctx.roundRect(-width / 2 - 16, top, width + 32, end - top, S === 'pixel' ? 0 : 16);
    ctx.fill();
  } else if (how.outline) {
    ctx.lineWidth = S === 'pixel' ? 22 : 20;
    ctx.strokeStyle = how.outline;
    ctx.strokeText(word.text, 0, size * 0.3);
  } else if (how.dim && local < word.start - 0.05) ctx.globalAlpha = 0.35;
  ctx.fillStyle = word.hot ? how.hot : how.text;
  ctx.fillText(word.text, 0, size * 0.3);
  ctx.restore();
}
