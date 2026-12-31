// Finds out who says what in a script like this one. Exactly two people can talk.
//   Anna: Why do cats purr?
//   Ben: Nobody is quite sure.
// "Myth:" and "Fact:" look the same as two names, so the person decides whether a script is a conversation.
import { linesOf } from './lines.js';

// A name of up to three words, a remark such as (laughing), and a colon. Chats put stars around names.
// A space has to follow the colon, so 10:30 and a web address are not names.
const LABEL =
  /^[*_]{0,2}(\p{L}[^\s:：()*]*(?: [^\s:：()*]+){0,2}) ?(?:\([^)]*\) ?)?[*_]{0,2}(?::[*_]{0,2}\s+|：[*_]{0,2}\s*)/u;
const LONGEST_NAME = 24;

function labelOf(line) {
  const [label, name] = line.match(LABEL) ?? [];
  return label && name.length <= LONGEST_NAME && label.length < line.length ? { label, name } : null;
}
// What the person wrote for a scene, with the name in front of it in a conversation.
export const saidIn = ({ speakers }, { speaker, line }) => (speakers ? `${speakers[speaker]}: ${line}` : line);

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// The two names, in the order in which they speak, or null when it isn't a conversation between two.
// A word like "Remember:" can stand in front of a line too. It is no speaker when it comes only once and others don't.
export function speakersOf(script) {
  const seen = [];
  for (const line of script.split(/\r\n?|\n/)) {
    const name = labelOf(line.trim())?.name;
    if (!name) continue;
    const known = seen.find((one) => same(one.name, name));
    if (known) known.times++;
    else seen.push({ name, times: 1 });
  }
  const often = seen.length > 2 ? seen.filter(({ times }) => times > 1) : seen;
  return often.length === 2 ? often.map(({ name }) => name) : null;
}

// Out: { speakers: ['Anna', 'Ben'], lines: ['Why do cats purr?', ...], owners: [0, ...] }, or null.
// The names are not in the lines, so nobody reads them aloud. A line without a name goes on with whoever spoke last.
export function conversationOf(script) {
  const speakers = speakersOf(script);
  if (!speakers) return null;
  const turns = [{ owner: 0, text: [] }];
  for (const line of script.split(/\r\n?|\n/).map((l) => l.trim())) {
    const found = labelOf(line);
    const owner = found ? speakers.findIndex((name) => same(name, found.name)) : -1;
    if (owner < 0) turns.at(-1).text.push(line);
    else turns.push({ owner, text: [line.slice(found.label.length)] });
  }
  const said = turns
    .map(({ owner, text }) => ({ owner, text: text.join('\n').trim() }))
    .filter(({ text }) => text)
    .flatMap(({ owner, text }) => linesOf(text).map((line) => ({ owner, line })));
  return { speakers, lines: said.map(({ line }) => line), owners: said.map(({ owner }) => owner) };
}
