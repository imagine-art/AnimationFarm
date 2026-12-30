// Finds the words that the built-in voice does not know. It reads them letter by letter with rules, and can be wrong.
// guesses   In: { text }   Out: the words, in order and at most 8
const MOST = 8;
let known; // a promise of all the words in the dictionary of the voice, 2.8 MB that belong to this site

async function load() {
  const answer = await fetch(new URL('headtts/dictionaries/en-us.txt', document.baseURI));
  if (!answer.ok) throw new Error(`No dictionary: ${answer.status}`);
  return wordsIn(await answer.text());
}
export const wordsIn = (dictionary) =>
  new Set(dictionary.split('\n').flatMap((line) => (line.startsWith(';;;') ? [] : [line.split('\t')[0]])));

// Like the voice: capitals without accents. A word that only adds one or two letters to a known one is no problem.
export function unknownWords(text, dictionary) {
  const found = new Map();
  for (const [word] of text.matchAll(/\p{L}[\p{L}\p{M}'’]*/gu)) {
    const plain = word.replace(/['’]s?$/i, '').replace(/’/g, "'");
    const key = plain
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (key.length < 2 || !/^[A-Z']+$/.test(key) || found.has(key)) continue;
    const near = key.length >= 5 && [1, 2].some((n) => dictionary.has(key.slice(0, -n)));
    if (!dictionary.has(key) && !near) found.set(key, plain);
  }
  return [...found.values()].slice(0, MOST);
}
export async function guesses({ text }) {
  known ??= load();
  try {
    return unknownWords(text, await known);
  } catch {
    known = undefined; // offline. The next look tries again
    return [];
  }
}
