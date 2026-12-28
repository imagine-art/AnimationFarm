// The words that were heard in the person's own recording, and where each line and word of the script is in it.
// remember, heardIn   keep what listen.js heard in an AudioBuffer, for as long as that buffer exists
// byWords   In: { guessed, lines, heard: [{ text, start, end }], rate, length, pauses: [[from, to]] }
//           guessed is what cutRecording found, pauses what pausesIn found, in seconds
//           Out: the same as cutRecording, timed by the heard words. Undefined when too little of the script was heard.
// Heard words are matched to the script letter by letter, so a misheard word, a number said in words or a language
// without spaces still lines up. The captions keep the words of the script. A word that was not heard gets a time
// between its neighbours. The model's clock can run a little late, so the pauses in the recording set it right, and
// each line ends in the middle of the pause nearest to where the heard words say it ends.

const memory = new WeakMap();
export const remember = (audio, words) => memory.set(audio, words);
export const heardIn = (audio) => memory.get(audio);

const ENOUGH = 0.5; // of the words of the script that was read
const MOST = 25_000_000; // letters of the script times letters heard. About 3 minutes of each
const LEAD = 0.05; // seconds before the first word
const TAIL = 0.06; // seconds after the last word, as cutRecording keeps
const GAP = 0.1; // seconds between two heard words that mean the second starts after a pause
const NEAR = 0.3; // seconds from a pause within which a line ends in it

const letters = (text) => [...text.normalize('NFKD').toLowerCase()].filter((c) => /[\p{L}\p{N}]/u.test(c));
const split = (line) => line.trim().split(/\s+/);

export function byWords({ guessed, lines, heard, rate, length, pauses = [] }) {
  if (!heard?.length || !guessed.length) return undefined;
  // The model can say that the last word it heard goes on long after the next one starts, or after the recording
  heard = heard.map((word, i) => ({
    ...word,
    end: Math.min(word.end, Math.max(word.start, heard[i + 1]?.start ?? word.end)),
  }));
  const late = lateness(heard, pauses);
  heard = heard.map((word) => ({ ...word, start: word.start - late, end: Math.min(length / rate, word.end - late) }));
  const script = lines.flatMap((line, l) =>
    split(line).flatMap((text, w) => letters(text).map((c, at) => ({ c, l, w, at }))),
  );
  const said = heard.flatMap(({ text, start, end }) => {
    const all = letters(text);
    return all.map((c, at) => ({ c, time: start + ((end - start) * at) / all.length, end }));
  });
  if (!script.length || !said.length || script.length * said.length > MOST) return undefined;
  const words = lines.map((line) => split(line).map((text) => ({ text, size: letters(text).length, found: [] })));
  for (const [s, h] of pairs(script, said)) words[script[s].l][script[s].w].found.push(h);
  const heardWord = (word) => word.size > 0 && word.found.length * 2 >= word.size;
  const last = words.findLastIndex((line) => line.some(heardWord));
  if (last < 0) return undefined;
  const read = words.slice(0, last + 1).flat();
  const counted = read.filter((word) => word.size > 0);
  if (read.filter(heardWord).length < ENOUGH * counted.length) return undefined;

  // The heard words, then the others spread by their length over what was heard between them, as cutRecording spreads
  // a line. A misheard word was still said where the model heard something else.
  const begin = guessed[0].from / rate;
  const finish = guessed.at(-1).to / rate - TAIL;
  for (const word of read)
    if (heardWord(word)) [word.start, word.end] = [said[word.found[0]].time, said[word.found.at(-1)].end];
  for (let i = 0; i < read.length;) {
    if (read[i].start !== undefined) {
      i++;
      continue;
    }
    let j = i;
    while (j < read.length && read[j].start === undefined) j++;
    const [after, before] = [i ? read[i - 1].found.at(-1) + 1 : 0, j < read.length ? read[j].found[0] : said.length];
    const between = said.slice(after, before);
    const next = j < read.length ? read[j].start : finish;
    const from = Math.max(i ? read[i - 1].end : begin, between[0]?.time ?? 0);
    const to = Math.max(from, Math.min(next, between.at(-1)?.end ?? next));
    const weight = (word) => word.text.length + 6;
    const all = read.slice(i, j).reduce((n, word) => n + weight(word), 0);
    let at = from;
    for (const word of read.slice(i, j)) {
      word.start = at;
      word.end = at += ((to - from) * weight(word)) / all;
    }
    i = j;
  }

  // Each cut lies between the end of a line and the start of the next, in samples.
  const kept = words.slice(0, last + 1);
  const cuts = [Math.max(0, Math.min(guessed[0].from, Math.round((kept[0][0].start - LEAD) * rate)))];
  for (let l = 1; l < kept.length; l++) {
    const [end, start] = [kept[l - 1].at(-1).end, kept[l][0].start];
    const at = start > end ? (end + start) / 2 : start;
    // The pause may be anywhere between the last word heard before the cut and the first heard after it
    const after = (kept[l - 1].findLast(heardWord) ?? kept[l - 1].at(-1)).end - NEAR;
    const before = (kept[l].find(heardWord) ?? kept[l][0]).start + NEAR;
    const near = pauses.filter(([from, to]) => to >= Math.min(after, at - NEAR) && from <= Math.max(before, at + NEAR));
    const pause = nearest(near, ([from, to]) => Math.max(0, from - at, at - to));
    // The next line starts when the talking starts again
    if (pause && pause[1] < kept[l][0].end) kept[l][0].start = pause[1];
    cuts.push(Math.max(cuts.at(-1) + 1, Math.round((pause ? (pause[0] + pause[1]) / 2 : at) * rate)));
  }
  cuts.push(Math.min(length, Math.max(guessed.at(-1).to, Math.round((kept.at(-1).at(-1).end + TAIL) * rate))));
  if (cuts.at(-1) <= cuts.at(-2)) return undefined;
  return kept.map((line, l) => {
    const [from, to] = [cuts[l], cuts[l + 1]];
    const time = (t) => Math.min((to - from) / rate, Math.max(0, t - from / rate));
    return { from, to, words: line.map(({ text, start, end }) => ({ text, start: time(start), end: time(end) })) };
  });
}

// How many seconds late the heard words are: the middle of how far each word heard after a pause is from the nearest
// place where the talking starts again. 0 without at least two such words within a second.
function lateness(heard, pauses) {
  const starts = pauses.slice(0, -1).map(([, to]) => to);
  const found = heard.flatMap(({ start }, i) => {
    if (i && start - heard[i - 1].end < GAP) return [];
    const again = nearest(starts, (to) => Math.abs(start - to));
    return again !== undefined && Math.abs(start - again) <= 1 ? [start - again] : [];
  });
  return found.length < 2 ? 0 : found.toSorted((a, b) => a - b)[Math.floor(found.length / 2)];
}
const nearest = (list, far) =>
  list.reduce((best, item) => (best === undefined || far(item) < far(best) ? item : best), undefined);

// The places where the same letter was heard, after lining up the two lists with the fewest changes.
function pairs(script, said) {
  const [n, m] = [script.length, said.length];
  const way = new Uint8Array((n + 1) * (m + 1)); // 0 both, 1 a letter of the script was not heard, 2 a letter was added
  let before = Uint32Array.from({ length: m + 1 }, (_, h) => h);
  for (let s = 1; s <= n; s++) {
    const row = new Uint32Array(m + 1);
    row[0] = s;
    way[s * (m + 1)] = 1;
    for (let h = 1; h <= m; h++) {
      const both = before[h - 1] + (script[s - 1].c === said[h - 1].c ? 0 : 1);
      const skip = before[h] + 1;
      const add = row[h - 1] + 1;
      row[h] = Math.min(both, skip, add);
      way[s * (m + 1) + h] = row[h] === both ? 0 : row[h] === skip ? 1 : 2;
    }
    before = row;
  }
  for (let h = 1; h <= m; h++) way[h] = 2;
  const found = [];
  for (let s = n, h = m; s > 0 || h > 0;) {
    const step = way[s * (m + 1) + h];
    if (step === 0) {
      if (script[s - 1].c === said[h - 1].c) found.push([s - 1, h - 1]);
      s--;
      h--;
    } else if (step === 1) s--;
    else h--;
  }
  return found.reverse();
}
