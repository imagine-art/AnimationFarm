// How the voice should say a word, such as "win" for Nguyen. The script and the captions keep the real spelling.
// sayings()     Out: [{ word, say }], as this browser remembers them
// keepSayings   In: that list   Out: the list that was kept, or null when the browser cannot store it
// respell       In: a line and the list   Out: { text, groups? }   what the voice reads, and which words changed
// wordTimes     In: the times of the words that were read, and the groups   Out: times for the words as they are written
const KEY = 'pedia.sayings';
const MOST = 100;
const LONGEST = 60; // letters

const tidy = (text) => (typeof text === 'string' ? text.normalize('NFC').replace(/\s+/g, ' ').trim() : '');
const usable = (text) => text.length <= LONGEST && /[\p{L}\p{N}]/u.test(text);

function clean(list) {
  const kept = new Map();
  for (const item of Array.isArray(list) ? list : []) {
    const [word, say] = [tidy(item?.word), tidy(item?.say)];
    if (usable(word) && usable(say)) kept.set(word, { word, say }); // the last one counts
  }
  return [...kept.values()].slice(0, MOST);
}
let unsaved; // the list of this page, when the browser cannot store it
export function sayings() {
  if (unsaved) return unsaved;
  try {
    return clean(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return []; // storage is off, or something else wrote there
  }
}
export function keepSayings(list) {
  const kept = clean(list);
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
    unsaved = undefined;
    return kept;
  } catch {
    unsaved = kept;
    return null;
  }
}

const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u; // words stand side by side
const PART = '[\\p{L}\\p{M}\\p{N}]';
const straight = (text) => text.replace(/’/g, "'");
const isAcronym = (word) => /\p{Lu}.*\p{Lu}/u.test(word) && !/\p{Ll}/u.test(word); // "US" is not "us"

function patternOf(word) {
  const plain = straight(word)
    .replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
    .replace(/'/g, "['’]")
    .replace(/ /g, '\\s+');
  const before = NO_SPACES.test(word[0]) ? '' : `(?<!${PART})`;
  const after = NO_SPACES.test(word.at(-1)) ? '' : `(?!${PART})`;
  return before + plain + after;
}

export function respell(line, list) {
  // Longer ones first, so that "New York Times" wins from "New York".
  const known = list.toSorted((a, b) => b.word.length - a.word.length);
  if (!known.length) return { text: line };
  const same = (found, word) => {
    const [a, b] = [straight(tidy(found)), straight(word)];
    return isAcronym(word) ? a === b : a.toLowerCase() === b.toLowerCase();
  };
  const words = [...line.matchAll(/\S+/gu)].map((m) => ({ from: m.index, to: m.index + m[0].length, text: m[0] }));
  const changes = [];
  for (const { word, say } of known)
    for (const match of line.matchAll(new RegExp(patternOf(word), 'giu'))) {
      const [from, to] = [match.index, match.index + match[0].length];
      if (same(match[0], word) && !changes.some((c) => from < c.to && to > c.from)) changes.push({ from, to, say });
    }
  if (!changes.length) return { text: line };
  changes.sort((a, b) => a.from - b.from);

  // One group for each written word, or for all the words that one change covers.
  const groups = [];
  for (const word of words) {
    const last = groups.at(-1);
    const joined = last && changes.some((c) => c.from < last.to && c.to > word.from);
    if (joined) {
      last.to = word.to;
      last.written.push(word.text);
    } else groups.push({ from: word.from, to: word.to, written: [word.text] });
  }
  const read = groups.map(({ from, to }) => {
    let text = '';
    let at = from;
    for (const change of changes.filter((c) => c.from >= from && c.to <= to)) {
      text += line.slice(at, change.from) + change.say;
      at = change.to;
    }
    return text + line.slice(at, to);
  });
  return {
    text: read.join(' '),
    groups: groups.map(({ written }, i) => ({ written, read: read[i].split(/\s+/).length })),
  };
}

export function wordTimes(words, groups) {
  // A voice without times, or one that counts words differently. The reel then estimates them.
  if (words.length !== groups.reduce((sum, group) => sum + group.read, 0)) return [];
  let at = 0;
  return groups.flatMap(({ written, read }) => {
    const said = words.slice(at, (at += read));
    if (read === written.length) return written.map((text, i) => ({ ...said[i], text }));
    const { start } = said[0];
    const { end } = said.at(-1);
    // Longer words get more of the time.
    const letters = written.reduce((sum, text) => sum + text.length, 0);
    let before = 0;
    return written.map((text) => {
      const from = start + ((end - start) * before) / letters;
      before += text.length;
      return { text, start: from, end: start + ((end - start) * before) / letters };
    });
  });
}
