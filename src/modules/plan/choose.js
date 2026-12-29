// Picks up to two pictures for one line. A line with no good picture gets none.
import { phrasesIn } from './phrases.js';
import { formsOf, hints, ODD_NAMES, things } from './words.js';

const ENGLISH = {
  things,
  hints,
  formsOf,
  tokensOf: (word) => word.replaceAll('’', "'").match(/[a-z]+(?:['-][a-z]+)*/g) ?? [], // a quote or dash only counts between letters
  byName: true, // the names of the pictures are English words too
};

// list: the words of another language, see lists.js
export function choosePictures({ line, vocabulary, most = 2, list = ENGLISH }) {
  // Caption words include numbers and punctuation. Keep their positions while matching phrases.
  const positions = [];
  const words = line
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .flatMap((word, i) => {
      const tokens = list.tokensOf(word);
      for (const token of tokens) positions.push(i);
      return tokens;
    });
  const known = (name) => Object.hasOwn(vocabulary, name);
  const all = (table, byName, limit) => {
    const lookup = (phrase) => {
      const picture = table.get(phrase.join(' '));
      if (picture === null) return null;
      const name = picture ?? (byName ? phrase.join('-') : '');
      return known(name) && (picture || !ODD_NAMES.has(name)) ? name : undefined;
    };
    const found = [];
    for (const { at, means } of phrasesIn({ words, formsOf: list.formsOf, lookup })) {
      if (!found.some((p) => p.icon === means)) found.push({ icon: means, word: positions[at] });
      if (found.length === limit) break;
    }
    return found;
  };
  const best = all(list.things, list.byName, most);
  return best.length ? best : all(list.hints, false, 1);
}
