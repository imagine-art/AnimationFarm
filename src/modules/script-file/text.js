// Bytes => text, or null when it is no text. Most files are UTF-8. Windows also writes UTF-16 and, in old programs,
// one byte for each letter.
const MARKS = [
  ['utf-8', [0xef, 0xbb, 0xbf]],
  ['utf-16le', [0xff, 0xfe]],
  ['utf-16be', [0xfe, 0xff]],
];

export function decode(bytes) {
  const marked = MARKS.find(([, mark]) => mark.every((byte, i) => bytes[i] === byte))?.[0];
  const kind = marked ?? guess(bytes);
  const text = new TextDecoder(kind).decode(bytes);
  // Text has no control characters, apart from line breaks and tabs.
  return /[\0-\x08\x0e-\x1a\x1c-\x1f]/.test(text) ? null : text;
}

function guess(bytes) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!bytes.includes(0)) return 'utf-8';
  } catch {
    // An older kind of text
  }
  // UTF-16 without a mark. Spaces and line breaks have a zero beside them in every language.
  let [even, odd] = [0, 0];
  for (let i = 0; i < bytes.length; i++) if (!bytes[i]) i % 2 ? odd++ : even++;
  if (bytes.length % 2 === 0 && odd > even * 4) return 'utf-16le';
  if (bytes.length % 2 === 0 && even > odd * 4) return 'utf-16be';
  return 'windows-1252';
}
