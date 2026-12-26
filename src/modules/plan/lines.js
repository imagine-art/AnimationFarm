// Cuts a script into lines. Each line becomes one scene.
const LONGEST = 240; // letters in one scene. More would leave the same picture up for too long
const MOST_LINES = 40;
const MOST_LETTERS = 4000;
const NEVER_LAST = new Set('mr mrs ms dr prof st mt gen sen rep vs fig approx e.g i.e'.split(' '));
const RARELY_LAST = new Set('etc a.m p.m u.s u.k u.n inc ltd co jr sr'.split(' ')); // only before a capital letter
const END = /[.!?…۔؟।。！？]+["'”’»)\]]*/gu;

const isCapital = (c) => /\p{Lu}/u.test(c);
const isSmall = (c) => /\p{Ll}/u.test(c);
const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);

export function linesOf(script) {
  const lines = paragraphs(script).flatMap(sentences).flatMap(shorten);
  return lines.length ? lines : [script.trim() || 'Hello'];
}

// Makes a list of lines fit in one storyboard: at most 4,000 letters, and at most 40 lines.
// Short neighbours are joined, so nothing is lost when there are many short lines.
export function fitLines(lines) {
  let letters = 0;
  const kept = [];
  for (const line of lines) {
    if (letters + line.length > MOST_LETTERS) break;
    letters += line.length;
    kept.push(line);
  }
  while (kept.length > MOST_LINES) {
    let best = 0;
    const length = (i) => kept[i].length + kept[i + 1].length;
    for (let i = 1; i < kept.length - 1; i++) if (length(i) < length(best)) best = i;
    // Don't trade the end of the script for spaces between sentences.
    const space = letters < MOST_LETTERS && !/[。！？]$/u.test(kept[best]) ? ' ' : '';
    letters += space.length;
    kept.splice(best, 2, kept[best] + space + kept[best + 1]);
  }
  return kept;
}

// An empty line always ends a sentence. A single line break does when the line was short and the next one starts fresh,
// as in a list. Text that was only wrapped to fit a page is put back together.
function paragraphs(script) {
  const parts = [''];
  let before = '';
  for (const line of script.split(/\r\n?|\n/).map((l) => l.replace(/\s+/g, ' ').trim())) {
    const fresh = !line || !before || (before.length < 60 && !isSmall(line[0]));
    if (fresh) parts.push(line);
    else parts[parts.length - 1] += ` ${line}`;
    before = line;
  }
  return parts.filter(Boolean);
}

function sentences(text) {
  const found = [];
  let from = 0;
  for (const match of text.matchAll(END)) {
    const to = match.index + match[0].length;
    if (!endsHere(text, match, to)) continue;
    found.push(text.slice(from, to).trim());
    from = to;
  }
  found.push(text.slice(from).trim());
  // Dots or quotes on their own belong to the sentence before them.
  return found.filter(Boolean).reduce((all, part) => {
    if (hasWords(part) || !all.length) all.push(part);
    else all[all.length - 1] += ` ${part}`;
    return all;
  }, []);
}

function endsHere(text, match, to) {
  const [mark] = match;
  const after = text.slice(to).trimStart()[0];
  if (after === undefined) return true;
  if (/[۔؟।。！？]/u.test(mark)) return true;
  if (!/\s/.test(text[to])) return isCapital(after) && isSmall(text[match.index - 1] ?? ''); // "home.The", not "3.5" or "site.com"
  if (isSmall(after) && (/["'”’»)\]]$/u.test(mark) || /^(\.{2,}|…)/.test(mark))) return false; // "Really?" she asked.
  if (mark !== '.') return true;
  // The words that matter are short. Looking further back would make a very long word take minutes.
  const word = text.slice(Math.max(0, match.index - 20), match.index).match(/[^\s("'“‘]*$/u)[0];
  if (NEVER_LAST.has(word.toLowerCase())) return false;
  if (RARELY_LAST.has(word.toLowerCase())) return isCapital(after);
  if (word.toLowerCase() === 'no') return !/\d/.test(after); // "No. 5"
  return !(isCapital(word) && word.length === 1 && word !== 'I' && isCapital(after)); // "J. K. Rowling"
}

// Cuts at a comma when there is one, then at a space, then anywhere.
function shorten(line) {
  const parts = [];
  let rest = line;
  while (rest.length > LONGEST) {
    const space = rest.slice(0, LONGEST);
    const comma = Math.max(...[...space.matchAll(/[,;:،、—–]\s/gu)].map((m) => m.index + 1), 0);
    let at = comma > LONGEST / 3 ? comma : space.lastIndexOf(' ');
    if (at <= 0) at = /[\uD800-\uDBFF]$/.test(space) ? LONGEST - 1 : LONGEST;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  return [...parts, rest].filter(Boolean);
}
