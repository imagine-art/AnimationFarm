// SRT uses absolute milliseconds. Word times in the finished reel are relative to their scene.
const ms = (seconds) => Math.round(seconds * 1000);
const stamp = (time) => new Date(time).toISOString().slice(11, 23).replace('.', ',');
const WIDTH = 40;

// Players read < and {\ as formatting, and SRT has no way to escape them. These wide letters look the same.
const plain = (text) => text.replaceAll('<', '＜').replaceAll('>', '＞').replaceAll('{\\', '｛\\');

function pieces({ text, start, end }) {
  text = text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  if (!text) return [];
  if (text.length <= WIDTH) return [{ text, start, end }];

  // An unbroken sentence or URL can stretch over multiple cues. Keep whole letters and emoji together.
  const letters = [...new Intl.Segmenter().segment(text)].map((part) => part.segment);
  const count = Math.ceil(letters.length / WIDTH);
  const at = (i) => Math.ceil((letters.length * i) / count);
  const time = (i) => start + ((end - start) * i) / count;
  return Array.from({ length: count }, (_, i) => ({
    text: letters.slice(at(i), at(i + 1)).join(''),
    start: time(i),
    end: time(i + 1),
    glued: i > 0,
  }));
}

const join = (words) =>
  words
    .map((w, i) => (i && !w.glued ? ' ' : '') + w.text)
    .join('')
    .trim();

// Prefer one line. Otherwise split between words as evenly as possible.
function wrap(words) {
  const line = join(words);
  if (words.length === 1 || line.length <= WIDTH) return line;
  let best;
  let width = WIDTH + 1;
  for (let i = 1; i < words.length; i++) {
    const left = join(words.slice(0, i));
    const right = join(words.slice(i));
    const widest = Math.max([...left].length, [...right].length);
    if (widest < width) {
      best = left + '\n' + right;
      width = widest;
    }
  }
  return best;
}

// Like the video, balance groups of up to five words. An SRT reader cannot shrink the font to fit.
function groups(words) {
  for (let count = Math.ceil(words.length / 5); count <= words.length; count++) {
    const at = (i) => Math.ceil((words.length * i) / count);
    const cues = Array.from({ length: count }, (_, i) => {
      const group = words.slice(at(i), at(i + 1));
      return { text: wrap(group), end: group.at(-1).end };
    });
    if (cues.every((cue) => cue.text)) return cues;
  }
}

// Web players read WebVTT text as markup. Escape the text after wrapping so entities don't change the line breaks.
const escapeVtt = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function subtitles({ scenes, duration }, format = 'srt') {
  const vtt = format === 'vtt';
  const time = (ms) => (vtt ? stamp(ms).replace(',', '.') : stamp(ms));
  let file = vtt ? 'WEBVTT\n\n' : '';
  let number = 0;
  let from = 0;
  for (const scene of scenes) {
    const limit = Math.min(scene.dur, duration - scene.start);
    const words = scene.words.flatMap(pieces).filter((word) => word.start < limit);
    if (!words.length) continue;
    from = Math.max(from, ms(scene.start));
    const stop = ms(scene.start + limit);
    const cues = groups(words);
    for (const [i, cue] of cues.entries()) {
      // The first caption appears with the scene, the last holds until the cut.
      const remaining = cues.length - i - 1;
      const cut = ms(scene.start + cue.end);
      const to = remaining ? Math.min(stop - remaining, Math.max(from + 1, cut)) : stop;
      if (to <= from) continue;
      const text = vtt ? escapeVtt(cue.text) : plain(cue.text);
      file += `${++number}\n${time(from)} --> ${time(to)}\n${text}\n\n`;
      from = to;
    }
  }
  return file;
}
