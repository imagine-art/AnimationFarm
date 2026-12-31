// Cuts a long script into parts, so that each of them fits in one reel and no word is left out.
import { blocksOf, linesOf, MOST_LETTERS, MOST_LINES } from './lines.js';

const INSIDE = 0.35; // what a cut inside a paragraph costs, compared with a part of twice the usual length

// In:  { script, seconds: the longest part, secondsOf: how long a line lasts }
// Out: [{ text, seconds }]. It has as few parts as possible, and they are about as long as each other.
// A part ends with a sentence, and with a paragraph when there is one near.
export function partsOf({ script, seconds, secondsOf }) {
  const lines = blocksOf(script).flatMap((block, at) => block.map((line, i) => ({ line, at, last: !block[i + 1] })));
  const long = lines.map(({ line }) => secondsOf(line));
  const all = long.reduce((sum, one) => sum + one, 0);
  const cuts = shortest(lines, long, seconds, all / Math.max(1, Math.ceil(all / seconds)));
  return cuts.map(([from, to]) => ({
    text: join(lines.slice(from, to)),
    seconds: long.slice(from, to).reduce((sum, one) => sum + one, 0),
  }));
}

// best[to] is the best way to cut the lines before `to`: first the fewest parts, then the lowest cost.
function shortest(lines, long, seconds, usual) {
  const best = [{ count: 0, cost: 0 }];
  for (let to = 1; to <= lines.length; to++) {
    let length = 0;
    let letters = 0;
    const inside = to < lines.length && !lines[to - 1].last ? INSIDE : 0;
    for (let from = to - 1; from >= 0; from--) {
      length += long[from];
      letters += lines[from].line.length;
      const fits = length <= seconds && letters <= MOST_LETTERS && to - from <= MOST_LINES;
      if (!fits && from < to - 1) break; // one line is always a part, however long it is
      const count = best[from].count + 1;
      const cost = best[from].cost + (length / usual - 1) ** 2 + inside;
      const now = best[to];
      if (!now || count < now.count || (count === now.count && cost < now.cost)) best[to] = { count, cost, from };
    }
  }
  const cuts = [];
  for (let to = lines.length; to > 0; to = best[to].from) cuts.unshift([best[to].from, to]);
  return cuts;
}

// The words of a part as a script of its own, with its paragraphs. Reading it again has to give the same lines, because
// links and picture changes count them. Where a paragraph would be cut in another way, every line gets its own.
function join(lines) {
  const wanted = lines.map(({ line }) => line);
  const blocks = [];
  for (const { line, at } of lines) (blocks[at - lines[0].at] ??= []).push(line);
  const whole = blocks
    .map((block) => [block.join(' '), block])
    .map(([text, block]) => (same(linesOf(text), block) ? text : block.join('\n\n')))
    .join('\n\n');
  return same(linesOf(whole), wanted) ? whole : wanted.join('\n\n');
}
const same = (a, b) => a.length === b.length && a.every((line, i) => line === b[i]);
