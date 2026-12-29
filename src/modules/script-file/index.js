// Job: read the words of a script out of a file.
// openScript  In: File, a Word document, a text file, or SRT or VTT subtitles   Out: { text, cut }
//             cut is true when only the start of a very long file is in the text
//             Fails with SCRIPT_TOO_BIG, SCRIPT_KIND, SCRIPT_EMPTY or SCRIPT_UNREADABLE
// The content decides what a file is, because the name can be wrong or missing. Nothing leaves the device.
import { isSubtitles, wordsOfSubtitles } from './subtitles.js';
import { decode } from './text.js';
import { wordsOfDocument } from './word.js';

const BIGGEST = 25 * 1024 * 1024; // bytes. A document can hold large photos beside a short script
const LONGEST = 100_000; // letters, about 25 times what a reel can use
const fail = (code) => Object.assign(new Error(code), { code });

// Files that people try, and that hold no plain words: PDF, old Word (and a Word file with a password), RTF.
const OTHER = [
  [0x25, 0x50, 0x44, 0x46],
  [0xd0, 0xcf, 0x11, 0xe0],
  [0x7b, 0x5c, 0x72, 0x74, 0x66],
];
const startsWith = (bytes, start) => start.every((byte, i) => bytes[i] === byte);

export async function openScript(file) {
  if (file.size > BIGGEST) throw fail('SCRIPT_TOO_BIG');
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw fail('SCRIPT_UNREADABLE'); // a folder, or a file that is gone
  }
  if (OTHER.some((start) => startsWith(bytes, start))) throw fail('SCRIPT_KIND');
  const words = tidy(startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) ? await fromWord(bytes) : fromText(bytes));
  if (!/[\p{L}\p{N}]/u.test(words)) throw fail('SCRIPT_EMPTY');
  const cut = words.length > LONGEST;
  return { text: cut ? shorten(words) : words, cut };
}

async function fromWord(bytes) {
  let words;
  try {
    words = await wordsOfDocument(bytes);
  } catch {
    throw fail('SCRIPT_UNREADABLE'); // damaged
  }
  if (words === null) throw fail('SCRIPT_KIND'); // a ZIP with something else in it
  return words;
}
function fromText(bytes) {
  const text = decode(bytes);
  // A picture or a video, for example. The words of a web page stand between too much else.
  if (text === null || /^\s*(<!doctype html|<html)\b/i.test(text)) throw fail('SCRIPT_KIND');
  return isSubtitles(text) ? wordsOfSubtitles(text) : text;
}

// One kind of line break, no spaces at the ends of lines, no invisible marks, and at most one empty line in a row.
const tidy = (text) =>
  text
    .replace(/\r\n?|[\u2028\u2029\v\f]/g, '\n')
    .replace(/[\u00ad\ufeff]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

function shorten(text) {
  const start = text.slice(0, LONGEST);
  const space = Math.max(start.lastIndexOf(' '), start.lastIndexOf('\n'));
  return (space > LONGEST - 1000 ? start.slice(0, space) : start.replace(/[\uD800-\uDBFF]$/, '')).trim();
}
