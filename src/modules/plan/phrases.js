// Finds the words and phrases of a list in a line, from left to right.
// In:  { words, formsOf, lookup(phrase) }   lookup answers what a phrase means, null when it must be skipped as a whole,
//      or undefined when it is not in the list
// Out: { at, means } for each one. at is the number of its first word
const LONGEST = 4; // words, as in "save a little"

export function* phrasesIn({ words, formsOf, lookup }) {
  // Tries the longest phrase first, so that "ice cream" is not ice.
  const find = (at) => {
    for (let size = Math.min(LONGEST, words.length - at); size > 0; size--) {
      const start = words.slice(at, at + size - 1);
      for (const last of formsOf(words[at + size - 1])) {
        const means = lookup([...start, last]);
        if (means !== undefined) return { means, size };
      }
    }
  };
  for (let at = 0; at < words.length;) {
    const hit = find(at);
    if (hit && hit.means !== null) yield { at, means: hit.means };
    at += hit?.size ?? 1;
  }
}
