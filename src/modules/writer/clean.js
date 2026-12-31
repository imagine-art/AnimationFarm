// Removes what AI chats add around a script: headings, bullets, labels, code fences, emoji and stage directions.
const LONGEST = 4000;
// A joiner goes only with the emoji that it joins. Words in Hindi, Sinhala and other scripts need theirs.
const EMOJI =
  /[\d#*]\uFE0F?\u20E3|\u200D(?=\p{Extended_Pictographic})|[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u20E3]/gu;
const LABEL =
  /^(narrator|voice[- ]?over|vo|host|speaker|hook|intro|outro|ending|cta|call to action|line \d+|scene \d+(\s*[-–—][^:]{1,60})?)\s*(\([^)]*\)|\[[^\]]*\])?\s*:\s*/i;
// Lines for whoever edits the video. Nobody says them.
const NOTE =
  /^(visuals?|b-?roll|sfx|sound effects?|background music|on-?screen text|text on screen)\s*(\([^)]*\))?\s*:/i;

// The time of a line, as in "[0:00-0:03]", "(3-6s)" or "0:03 - 0:06:". A time of day at the start of a sentence stays.
const CLOCK = String.raw`\d{1,2}(?::\d{2}){1,2}`;
const SECONDS = String.raw`\d{1,3}(?:\s*[-–—]\s*\d{1,3})?\s*(?:s|secs?|seconds?)`;
const RANGE = String.raw`${CLOCK}\s*[-–—]\s*${CLOCK}`;
const TIME = new RegExp(
  String.raw`^(?:[[(]\s*(?:${RANGE}|${CLOCK}|${SECONDS})\s*[\])]|(?:${RANGE}|0{1,2}:\d{2})(?=\s*(?:$|[-–—:|]|\s\p{Lu})))\s*[-–—:|]?\s*`,
  'u',
);
// Square brackets beside a sentence are a stage direction. Round ones can be a part of it, so they need such a word.
const ACTING =
  /^(short |long |dramatic |upbeat |soft |quick )*(pauses?|beat|whisper(s|ing)?|laugh(s|ing)?|chuckles?|sighs?|gasps?|smil(es|ing)|excited(ly)?|music|sfx|sound of|cut to|zooms?|fades?)\b/i;
const direction = (mark, words) => mark === '[' || ACTING.test(words);

// What a chat says before and after the script. "Let me know in the comments" is a part of it.
const HELLO = /^(sure|certainly|absolutely|of course)\b.*\bscript\b/i;
const OFFER = /^(let me know if you(['’]d| would)? (want|like|need)|(would you like|do you want|want) me to)\b/i;

export function cleanAnswer(text) {
  const inside = text.match(/```(?:\w*[ \t]*\r?\n)?([\s\S]*?)```/)?.[1]; // the script is often inside a code fence
  const lines = (inside ?? text)
    .split(/\r\n?|\n/)
    .map(cleanLine)
    .filter(Boolean);
  if (lines.length > 1 && (lines[0].endsWith(':') || HELLO.test(lines[0]))) lines.shift(); // "Here is your script:"
  if (lines.length > 1 && OFFER.test(lines.at(-1))) lines.pop();
  const quoted = lines.length > 1 && lines.every((line) => unquote(line) !== line);
  return shorten(unquote((quoted ? lines.map(unquote) : lines).join('\n')));
}

function cleanLine(line) {
  const plain = line.replace(EMOJI, '').replace(/\s+/g, ' ').trim();
  if (/^#{1,6}\s/.test(plain) || /^```/.test(plain) || /^([-*_] ?){3,}$/.test(plain)) return '';
  if (/^\*{0,2}[[(][^\])]*[\])]\*{0,2}$/.test(plain)) return ''; // a stage direction on its own line
  const words = plain
    .replace(/^>\s*/, '')
    .replace(/(\*\*|__)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/^([-*•–]|\d{1,2}[.)])\s+/, '')
    .replace(/(^|\s)[*_](\S(?:[^*_]*\S)?)[*_](?=[\s.,!?]|$)/g, '$1$2');
  if (NOTE.test(words)) return '';
  // A time, a direction and a label can come in any order: "[0:00] Narrator: (whispers) Cats purr."
  let before;
  let after = words;
  do {
    before = after;
    after = undirected(before.replace(TIME, '').replace(LABEL, '')).trim();
  } while (after !== before);
  return after;
}

// Takes stage directions off both ends of a line. "[It] works" and "[a link](...)" stay as they are.
function undirected(line) {
  return line
    .replace(/^([[(])([^\])]*)[\])]\s+(?=["“'‘¿¡]?[\p{Lu}\p{N}\p{Lo}[(])/u, (all, mark, words) =>
      direction(mark, words) ? '' : all,
    )
    .replace(/(?<=[.!?…。！？]["”'’]?)\s*([[(])([^\])]*)[\])]$/u, (all, mark, words) =>
      direction(mark, words) ? '' : all,
    )
    .replace(/\s*\((short |long )?(pause|beat)\)/gi, '');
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
