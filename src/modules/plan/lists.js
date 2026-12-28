// The words of the languages that we know besides English. Each one has a list in its own file, which is loaded when
// somebody writes a script in it:
//   endings  what a word can end with, and what stands there in its plain form: "ces z" finds luz in luces
//   not      phrases with a word that means something else here, such as "en train de" in French. They get no picture
//   things, hints           words for each picture, as in words.js. A wrong picture is worse than none
//   moods, acts, places     words for the face of the character, what it does, and where it stands
// A word that means two things stays out, or stands in a phrase that has only one meaning.
import { COMMON, languageOf } from './language.js';
import * as english from './words.js';

const LISTS = {
  es: () => import('./spanish-words.js'),
  fr: () => import('./french-words.js'),
  de: () => import('./german-words.js'),
  pt: () => import('./portuguese-words.js'),
  hi: () => import('./hindi-words.js'),
  ur: () => import('./urdu-words.js'),
};
export const LANGUAGES = Object.keys(LISTS);

// The same word can be typed in different ways. In Hindi and Urdu some of its signs are often left out, and an Arabic
// keyboard has its own versions of three Urdu letters.
const SAME = { ß: 'ss', œ: 'oe', '\u0901': '\u0902', ي: 'ی', ى: 'ی', ك: 'ک', ه: 'ہ', أ: 'ا' };
export const fold = (text) =>
  text
    .toLowerCase()
    .normalize('NFC')
    .replace(/[\u200b-\u200f\u093c\u064b-\u0652\u0670]/g, '')
    .replace(/[ßœ\u0901يىكهأ]/g, (letter) => SAME[letter]);
export const tokensOf = (text) => fold(text).match(/[\p{L}\p{M}]+/gu) ?? [];

const pairs = (list = '') => list.split(', ').filter(Boolean);
const table = (words, not) =>
  new Map([
    ...Object.entries(words).flatMap(([name, list]) => pairs(list).map((word) => [fold(word), name])),
    ...pairs(not).map((phrase) => [fold(phrase), null]),
  ]);

function compile({ endings, not, things, hints, moods, acts, places }, common) {
  const ends = pairs(endings)
    .map((pair) => pair.split(' '))
    .sort(([a], [b]) => a.length - b.length); // the plain form that is most like the word comes first
  // Hindi and Urdu scripts also hold English words, such as AI, in their own letters.
  const add = (words, own) => (common ? own : new Map([...words, ...own]));
  return {
    things: add(english.things, table(things, not)),
    hints: add(english.hints, table(hints, not)),
    moods: table(moods, not),
    acts: table(acts, not),
    places: table(places, not),
    tokensOf,
    formsOf: (word) => [
      ...(common ? [word] : english.formsOf(word)),
      ...ends
        // The German "ein" is not an egg ("Ei") with an ending.
        .filter(([end]) => !common?.has(word) && word.length >= end.length + 2 && word.endsWith(end))
        .map(([end, put = '']) => word.slice(0, -end.length) + put),
    ],
  };
}

const NOTHING = compile({ things: {}, hints: {}, moods: {}, acts: {}, places: {} }, new Set());
const loaded = new Map();
// In: 'es'   Out: its words. A language without a list gets no words at all, because the English ones would be wrong.
export const listOf = (language) => loaded.get(language) ?? NOTHING;

// In: a script   Out: a promise while the words of its language are still on their way, or undefined when nothing is
// missing. Without a connection the reel is made without them.
const coming = new Map();
export function loadWords(text) {
  const language = languageOf(text);
  if (!LISTS[language] || loaded.has(language)) return undefined;
  if (!coming.has(language))
    coming.set(
      language,
      LISTS[language]().then(
        (list) => void loaded.set(language, compile(list.default, COMMON[language])),
        () => void loaded.set(language, NOTHING),
      ),
    );
  return coming.get(language);
}

// In: 'perro'   Out: ['dog'], the pictures of a word in the languages that somebody wrote a script in
export function picturesFor(text) {
  const phrase = tokensOf(text).join(' ');
  return [...loaded].flatMap(([language, { things, hints, formsOf }]) =>
    // The lists for Hindi and Urdu hold the English words too. Those are found without them.
    !COMMON[language] && /\p{Script=Latin}/u.test(phrase)
      ? []
      : formsOf(phrase).flatMap((form) => things.get(form) ?? hints.get(form) ?? []),
  );
}
