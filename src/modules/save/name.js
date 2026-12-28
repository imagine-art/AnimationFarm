// The name of a saved file, from the first words of the script.
// fileName   In: the first line, in any language   Out: 'animationfarm-coffee-has-a-fake', without the extension
const WORDS = 4;
const LONGEST = 160; // bytes. Most systems stop at 255 with the ending, and a Hindi letter takes 3
const NO_SPACES =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const size = (text) => new TextEncoder().encode(text).length;

// Latin letters lose their accents. In other scripts a mark is part of the word, so there it stays.
const simple = (line) =>
  line
    .normalize('NFKD')
    .toLowerCase()
    .replace(/(?<=\p{Script=Latin})[\u0300-\u036f]+|['’\u200d]/gu, '')
    .normalize('NFC');

// Japanese, Chinese and Thai do not put spaces between words. The browser knows where their words end.
function split(run) {
  if (!NO_SPACES.test(run)) return [run];
  const parts = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(run);
  return Array.from(parts, (part) => part.segment);
}

function shorten(word, room) {
  let short = '';
  for (const { segment } of new Intl.Segmenter().segment(word)) {
    if (size(short + segment) > room) break;
    short += segment;
  }
  return short;
}

export function fileName(line) {
  const runs = simple(line).match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) ?? [];
  let name = 'animationfarm';
  for (const word of runs.flatMap(split).slice(0, WORDS)) {
    const next = shorten(word, LONGEST - size(name) - 1);
    if (next) name += '-' + next;
    if (next !== word) break;
  }
  return name;
}
