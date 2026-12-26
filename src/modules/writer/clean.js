// Removes what AI chats add around a script: headings, bullets, labels, code fences, emoji and stage directions.
const LONGEST = 4000;
// A joiner goes only with the emoji that it joins. Words in Hindi, Sinhala and other scripts need theirs.
const EMOJI =
  /[\d#*]\uFE0F?\u20E3|\u200D(?=\p{Extended_Pictographic})|[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u20E3]/gu;
const LABEL =
  /^(narrator|voice ?over|vo|host|speaker|hook|intro|outro|ending|scene \d+|line \d+)\s*(\([^)]*\))?\s*:\s*/i;

export function cleanAnswer(text) {
  const inside = text.match(/```(?:\w*[ \t]*\r?\n)?([\s\S]*?)```/)?.[1]; // the script is often inside a code fence
  const lines = (inside ?? text)
    .split(/\r\n?|\n/)
    .map(cleanLine)
    .filter(Boolean);
  if (lines.length > 1 && lines[0].endsWith(':')) lines.shift(); // "Here is your script:"
  return shorten(unquote(lines.join('\n')));
}

function cleanLine(line) {
  const plain = line.replace(EMOJI, '').replace(/\s+/g, ' ').trim();
  if (/^#{1,6}\s/.test(plain) || /^```/.test(plain) || /^([-*_] ?){3,}$/.test(plain)) return '';
  if (/^\*{0,2}[[(][^\])]*[\])]\*{0,2}$/.test(plain)) return ''; // a stage direction on its own line
  return plain
    .replace(/^>\s*/, '')
    .replace(/(\*\*|__)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/^([-*•–]|\d{1,2}[.)])\s+/, '')
    .replace(/(^|\s)[*_](\S(?:[^*_]*\S)?)[*_](?=[\s.,!?]|$)/g, '$1$2')
    .replace(LABEL, '')
    .trim();
}

// Only when one pair of quotation marks holds everything.
function unquote(text) {
  const [, inner] = text.match(/^["“]([^"“”]*)["”]$/) ?? [];
  return inner?.trim() ?? text;
}

function shorten(text) {
  if (text.length <= LONGEST) return text;
  const cut = text.slice(0, LONGEST + 1);
  const boundary = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'));
  // Scripts without spaces may have only an opening label. Don't drop the entire passage.
  if (boundary >= LONGEST - 240) return cut.slice(0, boundary).trim();
  return cut
    .slice(0, LONGEST)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim();
}
