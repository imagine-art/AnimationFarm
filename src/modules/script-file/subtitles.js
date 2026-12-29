// The words of SRT and VTT subtitles, without numbers, times and formatting.
const TIME = String.raw`(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}`;
const TIMING = new RegExp(String.raw`^\s*${TIME}\s*-->\s*${TIME}(?:\s.*)?$`);
const NAMED = { amp: '&', lt: '<', gt: '>', nbsp: ' ', lrm: '', rlm: '' };

const linesOf = (text) => text.replace(/^\ufeff/, '').split(/\r\n?|\n/);
export const isSubtitles = (text) => linesOf(text).some((line) => TIMING.test(line));

export function wordsOfSubtitles(text) {
  const lines = linesOf(text);
  const web = /^WEBVTT(\s|$)/.test(lines[0]);
  const cues = [];
  let open = false; // inside a cue. What stands before the first one, and a VTT comment, is not read out
  lines.forEach((line, i) => {
    if (TIMING.test(line)) {
      cues.push({ lines: [], brief: isBrief(line) });
      open = true;
    } else if (!line.trim()) {
      if (web) open = false;
    } else if (open && !isName(lines, i, web)) cues.at(-1).lines.push(line);
  });
  const spoken = cues
    .map(({ lines, brief }) => ({ brief, said: plain(lines.join('\n'), web) }))
    .filter(({ said }) => said.length);
  // Live captions repeat the line from before while the next one comes in, or for a moment on its own. Somebody who
  // really says a word twice gets a whole cue for it.
  const all = spoken.flatMap(({ said, brief }, i) => {
    const again = said[0].words === spoken[i - 1]?.said.at(-1).words && (said.length > 1 || brief);
    return again ? said.slice(1) : said;
  });
  // Two people in one cue each get a line. Otherwise a sentence goes on in the next line, until it ends.
  return all.reduce((text, { words, turn }) => {
    if (!text) return words;
    return text + (turn || /[.!?…۔؟।。！？]["'”’»)\]]*$/u.test(text) ? '\n' : ' ') + words;
  }, '');
}

const seconds = (time) => time.split(':').reduce((sum, part) => sum * 60 + Number(part.replace(',', '.')), 0);
function isBrief(line) {
  const [from, to] = line.match(new RegExp(TIME, 'g')).map(seconds);
  return to - from < 0.1;
}
// The number or the name of the next cue stands right above its time.
const isName = (lines, i, web) =>
  TIMING.test(lines[i + 1] ?? '') && (web ? !lines[i - 1]?.trim() : /^\s*\d+\s*$/.test(lines[i]));

function plain(cue, web) {
  const words = cue
    .replace(/<\/?(?:[a-z][^<>]*|[\d:.]+)>/gi, '') // <i>, <v Anna> and the times inside a line
    .replace(/\{\\[^{}]*\}/g, '');
  return (web ? words.replace(/&(\w+);/g, (all, name) => NAMED[name] ?? all) : words)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .map((line) => ({ turn: /^[-–—] ?\S/.test(line), words: line.replace(/^[-–—] ?(?=\S)/, '') }))
    .filter(({ words }) => words);
}
