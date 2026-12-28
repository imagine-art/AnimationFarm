// Job: find what someone typed among the names. No network, no page.
// In:  { words, categories: [{ name, about }], creators: [{ name, handle, category: { name } }], most }
// Out: { categories, creators }, the best matches first
// Every word has to match. A pasted address of a profile counts as its handle.
const plain = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

// tiktok.com/@name, youtube.com/@name/videos, youtube.com/c/name and instagram.com/name/ all give the name.
function handleIn(typed) {
  const path = /^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/([^?#\s]+)/i.exec(typed.trim())?.[1];
  const parts = path?.split('/').filter((part) => part && !/^(c|user|channel)$/i.test(part)) ?? [];
  return readable(parts.find((part) => part.startsWith('@')) ?? parts[0]);
}
// Browsers copy an address with letters such as é as codes: %C3%A9.
function readable(part) {
  try {
    return part && decodeURIComponent(part);
  } catch {
    return part; // a % that is not part of a code
  }
}
function wordsOf(typed) {
  return plain(handleIn(typed) ?? typed)
    .split(/[\s@,]+/)
    .filter(Boolean);
}

// 3 for the start of a word in the name, 2 for the middle of one, 1 for anything else that we know about it
function score(words, name, rest) {
  const [title, other] = [plain(name), plain(rest)];
  let sum = 0;
  for (const word of words) {
    let at = title.indexOf(word);
    const inside = at >= 0;
    // "art" is in the middle of "Smart Art" first, and then at the start of a word.
    while (at > 0 && !/[^\p{L}\p{N}]/u.test(title[at - 1])) at = title.indexOf(word, at + 1);
    if (at >= 0) sum += 3;
    else if (inside) sum += 2;
    else if (other.includes(word)) sum += 1;
    else return 0;
  }
  return sum;
}
const best = (list, most, scoreOf) =>
  list
    .map((item, i) => ({ item, i, score: scoreOf(item) }))
    .filter((found) => found.score)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, most)
    .map((found) => found.item);

export function find({ words: typed, categories, creators, most }) {
  const words = wordsOf(typed);
  if (!words.length) return { categories: [], creators: [] };
  return {
    categories: best(categories, most, ({ name, about }) => score(words, name, about)),
    creators: best(creators, most, ({ name, handle, category }) => score(words, name, `${handle} ${category.name}`)),
  };
}
