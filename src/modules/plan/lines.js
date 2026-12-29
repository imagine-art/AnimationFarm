// Cuts a script into lines. Each line becomes one scene.
const LONGEST = 240; // letters in one scene. More would leave the same picture up for too long
const MOST_LINES = 40;
const MOST_LETTERS = 4000;
const set = (words) => new Set(words.split(' '));
// Links and film drafts made before the new cuts refer to scenes by position.
const OLD_TITLES = set('mr mrs ms dr prof st mt gen sen rep vs fig approx e.g i.e');
const OLD_SHORT = set('etc a.m p.m u.s u.k u.n inc ltd co jr sr');
const TITLES = set('capt sgt lt col maj cpl pvt cmdr rev gov messrs');
// These end a sentence only before a capital letter.
const RARELY_LAST = set('u.s.a d.c b.c a.d l.a ph.d m.d tbsp tsp oz lb lbs ft hr hrs');
const BEFORE_NUMBER = set('no jan feb mar apr jun jul aug sep sept oct nov dec p pp ch vol ca est'); // "Jan. 5"
// "The U.S. Army", but not "I was in the U.S. It was cold."
const COUNTRY = set('u.s u.k u.n');
const OF_A_COUNTRY =
  /^(Army|Navy|Air Force|Marines?|Coast Guard|Government|Congress|Senate|House of|President|Supreme Court|Constitution|Capitol|Treasury|Department|Embassy|Census|Secretary|Security Council|General Assembly|Parliament|Prime Minister)\b/;
const DAY = /^((Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?|[ECMP][SD]?T|GMT|UTC)\b/; // "at 9 a.m. Monday"
const STARTER =
  /^(The|It|He|She|They|We|I|You|This|That|These|Those|There|But|And|So|Then|His|Her|My|Our|Your)(?=[\s'’,])/;
const LABEL = /^\d{1,2}[.)]\s/; // the number in front of a step in a list
const END = /[.!?…۔؟।。！？]+["'”’»)\]]*/gu;

const isCapital = (c) => /\p{Lu}/u.test(c);
const isSmall = (c) => /\p{Ll}/u.test(c);
const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);

// Scripts that are written without spaces between words: Chinese, Japanese, Thai and the like.
const SPACELESS = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;
const WORD_SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'word' });
const segment = (run) => {
  const parts = [...WORD_SEGMENTER.segment(run)].filter((part) => part.isWordLike).map((part) => part.segment);
  return parts.length ? parts : [run];
};

// The words of one line, for timing and counting. A spaced script keeps its words and punctuation exactly as before;
// a run of a spaceless script is split into its own words, so a sentence is no longer counted and timed as one word.
export function wordsOf(line) {
  return line
    .trim()
    .split(/\s+/)
    .flatMap((token) => (SPACELESS.test(token) ? segment(token) : [token]));
}

// A short, unfinished sentence or a single question is a topic. Keep complete scripts as written.
export function isIdea({ words }) {
  const text = words.trim();
  return (
    !!text &&
    !/[\r\n]/.test(text) &&
    !/[.!…۔।。！]["'”’»)\]]*$/u.test(text) &&
    wordsOf(text).length <= 40 &&
    sentences(text).length === 1
  );
}

export function linesOf(script, legacy = false) {
  const lines = paragraphs(script, legacy)
    .flatMap((text) => sentences(text, legacy))
    .flatMap(shorten);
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
function paragraphs(script, legacy) {
  const parts = [''];
  let before = '';
  let listed = false;
  for (const line of script.split(/\r\n?|\n/).map((l) => l.replace(/\s+/g, ' ').trim())) {
    listed ||= /^1[.)]\s/.test(line);
    const step = !legacy && listed && LABEL.test(line);
    const fresh = !line || !before || step || (before.length < 60 && !isSmall(line[0]));
    if (fresh) parts.push(line);
    else parts[parts.length - 1] += ` ${line}`;
    before = line;
  }
  return parts.filter(Boolean);
}

function sentences(text, legacy = false) {
  // Inline steps need not end in punctuation. Split a consecutive list before cutting its sentences.
  if (!legacy && /(?:^|:\s)1[.)]\s/.test(text)) {
    const parts = text.split(/\s+(?=\d{1,2}[.)]\s)/);
    const steps = LABEL.test(parts[0]) ? parts : parts.slice(1);
    if (steps.length > 1 && steps.every((part, i) => parseInt(part, 10) === i + 1))
      return parts.flatMap((part) => sentences(part));
  }
  const found = [];
  let from = 0;
  // After an introduction, a second label distinguishes a list from an answer like "How many? 1. Good."
  let step = /\s2\.\s/.test(text) ? 0 : undefined;
  for (const match of text.matchAll(END)) {
    const to = match.index + match[0].length;
    const number = match[0] === '.' && match.index - from < 4 && LABEL.test(text.slice(from, to + 1).trimStart());
    if (!legacy && number && (!from || parseInt(text.slice(from), 10) === step + 1)) {
      step = parseInt(text.slice(from), 10);
      continue;
    }
    if (!endsHere(text, match, to, legacy)) continue;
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

function endsHere(text, match, to, legacy) {
  const [mark] = match;
  const rest = text.slice(to).trimStart();
  const after = rest[0];
  if (after === undefined) return true;
  if (/[۔؟।。！？]/u.test(mark)) return true;
  // "home.The", not "3.5", "site.com" or "Ph.D."
  if (!/\s/.test(text[to]))
    return isCapital(after) && isSmall(text[match.index - 1] ?? '') && (legacy || rest[1] !== '.');
  if (isSmall(after) && (/["'”’»)\]]$/u.test(mark) || /^(\.{2,}|…)/.test(mark))) return false; // "Really?" she asked.
  if (mark !== '.') return true;
  // The words that matter are short. Looking further back would make a very long word take minutes.
  const word = text.slice(Math.max(0, match.index - 20), match.index).match(/[^\s("'“‘]*$/u)[0];
  const short = word.toLowerCase();
  if (OLD_TITLES.has(short)) return false;
  if (legacy) {
    if (OLD_SHORT.has(short)) return isCapital(after);
    if (short === 'no') return !/\d/.test(after);
    return !(isCapital(word) && word.length === 1 && word !== 'I' && isCapital(after));
  }
  if (TITLES.has(short)) return false;
  if (BEFORE_NUMBER.has(short)) return !/\d/.test(after);
  if (COUNTRY.has(short) && OF_A_COUNTRY.test(rest)) return false;
  if (/^[ap]\.m$/.test(short) && DAY.test(rest)) return false;
  if (OLD_SHORT.has(short) || RARELY_LAST.has(short)) return isCapital(after);
  // "J. K. Rowling" and "J.R.R. Tolkien", but not "Take vitamin C. It helps."
  const initials = /^(\p{Lu}\.)*\p{Lu}$/u.test(word) && word !== 'I';
  return !(initials && isCapital(after) && !STARTER.test(rest));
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
