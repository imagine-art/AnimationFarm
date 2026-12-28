// The question about pictures, and reading what the AI answers. Only names from the list can come out of it.
import { fail } from './chat.js';

export const picturesText = ({ lines, names }) =>
  `Here are the lines of a short video. For each line, choose one or two pictures that show what the line is about.
Use only names from this list: ${names.join(', ')}.
Reply with JSON only: one list of names for each line, in order, such as [["coffee"],["brain","flask"]].
The lines:
${lines.map((line, i) => `${i + 1}. ${line}`).join('\n')}`;

export function readPictures({ answer, lines, names }) {
  const known = new Set(names);
  const rows = listsIn(answer).find(
    (list) => list.length === lines.length && list.some((row) => typeof row === 'string' || Array.isArray(row)),
  );
  if (!rows) throw fail('NO_ANSWER');
  return rows.map((row) => [...new Set([row].flat())].filter((name) => known.has(name)).slice(0, 2));
}

// Every outermost list in the answer. An AI can write other words with brackets before and after the one we asked for.
function listsIn(answer) {
  const lists = [];
  let [depth, from] = [0, 0];
  // A bracket in quotation marks is part of a name.
  for (const { 0: mark, index } of answer.matchAll(/"(?:[^"\\\n]|\\.)*"|[[\]]/g)) {
    if (mark === '[' && !depth++) from = index;
    if (mark !== ']' || !depth || --depth) continue;
    try {
      lists.push(JSON.parse(answer.slice(from, index + 1)));
    } catch {
      // only words in brackets
    }
  }
  return lists;
}
