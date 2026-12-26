// For your own recording, in any language. Finds out when every word is spoken and how the mouth moves.
//   node engine/voice/own-voice.mjs examples/my-video my-recording.wav
// In:  <folder>/script.json with the words exactly as you spoke them, and a recording of one or more people.
// Out: <folder>/voice.wav and <folder>/timing.json, in the same form as voice.mjs writes them.
// How: it listens for pauses, gives every part of a sentence its place between two pauses, and shares the time in it
// by the length of the words. Leave a short pause at every full stop and comma, then this works well.
// If the free tool Rhubarb Lip Sync is installed, the mouths come from it, and they are better.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mark } from './voice.mjs';

const STEP = 0.01; // seconds
const round = (n) => Math.round(n * 1000) / 1000;

// Loudness every hundredth of a second, and where somebody speaks
function listen(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-af', 'highpass=f=90', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { maxBuffer: 1 << 29 });
  const pcm = new Int16Array(raw.buffer, raw.byteOffset, raw.length >> 1), n = Math.floor(pcm.length / 160), loud = new Float32Array(n);
  for (let i = 0; i < n; i++) { let sum = 0; for (let k = 0; k < 160; k++) sum += pcm[i * 160 + k] ** 2; loud[i] = Math.sqrt(sum / 160) / 32768; }
  const sorted = [...loud].sort((a, b) => a - b), high = sorted[Math.floor(n * 0.95)], low = sorted[Math.floor(n * 0.05)];
  const limit = Math.max(low * 2.5, high * 0.045), on = Array.from(loud, (v) => v > limit);
  // Sounds shorter than 0.04 s are clicks. Gaps shorter than 0.09 s belong to the word.
  const fill = (value, most) => { for (let i = 0; i < n;) { let k = i; while (k < n && on[k] === on[i]) k++; if (on[i] === value && k - i < most && i > 0 && k < n) on.fill(!value, i, k); i = k; } };
  fill(true, 4); fill(false, 9);
  const runs = [];
  for (let i = 0; i < n;) { let k = i; while (k < n && on[k] === on[i]) k++; if (on[i]) runs.push([i * STEP, k * STEP]); i = k; }
  return { loud, high, runs, seconds: pcm.length / 16000 };
}

const weight = (word) => 1.2 + (word.match(/[\p{L}\p{N}]/gu)?.length ?? 1);

// Puts the parts of the sentences on the runs of speech. Each boundary is either in a pause or, if no pause is there, inside a run.
function place(parts, runs) {
  const total = runs.reduce((s, [a, b]) => s + b - a, 0), whole = parts.reduce((s, p) => s + p.weight, 0);
  const at = (active) => { for (const [a, b] of runs) { if (active <= b - a + 1e-9) return a + active; active -= b - a; } return runs.at(-1)[1]; };
  const pauses = runs.slice(1).map(([a], i) => ({ from: runs[i][1], to: a, active: runs.slice(0, i + 1).reduce((s, [x, y]) => s + y - x, 0) }));
  // The cheapest way to give every boundary a pause, in order. Long pauses fit the end of a sentence better.
  const want = []; let sum = 0;
  for (const p of parts.slice(0, -1)) { sum += p.weight; want.push({ active: (sum / whole) * total, strong: p.strong }); }
  const cost = (w, p) => Math.abs(w.active - p.active) / 0.45 - Math.min(1.2, (p.to - p.from) * (w.strong ? 3 : 1.6)), skip = 0.9;
  const W = want.length, P = pauses.length, best = Array.from({ length: W + 1 }, () => new Float64Array(P + 1)), from = Array.from({ length: W + 1 }, () => new Int8Array(P + 1));
  for (let i = 1; i <= W; i++) { best[i][0] = i * skip; from[i][0] = 1; }
  for (let i = 1; i <= W; i++) for (let k = 1; k <= P; k++) {
    const options = [best[i - 1][k - 1] + cost(want[i - 1], pauses[k - 1]), best[i - 1][k] + skip, best[i][k - 1]];
    const m = options.indexOf(Math.min(...options)); best[i][k] = options[m]; from[i][k] = m;
  }
  const cuts = new Array(W);
  for (let i = W, k = P; i > 0;) { const m = from[i][k]; if (m === 0 && k > 0) { cuts[i - 1] = pauses[k - 1]; i--; k--; } else if (m === 2) k--; else { cuts[i - 1] = null; i--; } }
  let begin = runs[0][0];
  return parts.map((p, i) => {
    const cut = cuts[i], end = i === W ? runs.at(-1)[1] : cut ? cut.from : Math.max(begin + 0.1, at(want[i].active)), out = { ...p, start: begin, end };
    begin = i === W ? end : cut ? cut.to : end;
    return out;
  });
}

// Mouth drawings from letters. Good enough for Latin letters. Other scripts open the mouth by loudness.
const LETTERS = [[/^(th|l)/, 'H'], [/^(p|b|m)/, 'A'], [/^(f|v|ph)/, 'G'], [/^(oo|ou|u|w|qu)/, 'F'], [/^(o|r)/, 'E'], [/^a/, 'D'], [/^(e|h)/, 'C'], [/^[a-z]/, 'B']];
function mouthsOf(word, loud, high) {
  const plain = word.text.toLowerCase().normalize('NFD').replace(/[^\p{L}]/gu, ''), shapes = [];
  if (/^[a-z]+$/.test(plain)) for (let rest = plain; rest;) { const [rule, shape] = LETTERS.find(([r]) => r.test(rest)); rest = rest.slice(rest.match(rule)[0].length); if (shapes.at(-1) !== shape) shapes.push(shape); }
  const long = word.end - word.start, count = shapes.length ? Math.max(1, Math.min(shapes.length, Math.round(long / 0.07))) : Math.max(1, Math.round(long / 0.11));
  return Array.from({ length: count }, (_, i) => {
    const start = word.start + (long / count) * i, level = loud[Math.min(loud.length - 1, Math.round((start + long / count / 2) / STEP))] / high;
    let shape = shapes.length ? shapes[Math.floor((i / count) * shapes.length)] : level > 0.75 ? 'D' : level > 0.4 ? 'C' : level > 0.15 ? 'B' : 'A';
    if (level < 0.25 && 'DCE'.includes(shape)) shape = 'B';
    return { shape, start: round(start), end: round(start + long / count), who: word.who };
  });
}

function rhubarb(wav, text, lines) {
  if (spawnSync('rhubarb', ['--version']).status !== 0) return null;
  const note = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mouths-')), 'text.txt');
  fs.writeFileSync(note, text);
  const latin = /^[\x00-\u024f\u2010-\u2027]*$/.test(text);
  const out = JSON.parse(execFileSync('rhubarb', ['-f', 'json', '-r', latin ? 'pocketSphinx' : 'phonetic', '-d', note, wav], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }));
  return out.mouthCues.map((m) => ({ shape: m.value, start: m.start, end: m.end, who: (lines.findLast((l) => m.start >= l.start - 0.1) ?? lines[0]).who }));
}

export async function useRecording(folder, recording) {
  const script = JSON.parse(fs.readFileSync(path.join(folder, 'script.json'), 'utf8')), wav = path.join(folder, 'voice.wav');
  const { loud, high, runs, seconds } = listen(recording);
  if (!runs.length) throw new Error('Nobody speaks in this recording');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', recording, '-ac', '1', '-ar', '48000', wav]);
  const parts = [];
  script.lines.forEach((line, i) => {
    const words = (line.say ?? '').trim().split(/\s+/).filter(Boolean); let part = null;
    for (const [k, text] of words.entries()) {
      if (!part) parts.push((part = { line: i, who: line.who ?? null, words: [], weight: 0 }));
      part.words.push(text); part.weight += weight(text);
      if (/[.!?;:,\u060c\u061b\u061f\u06d4\u0964\u0965\u2026]["'\u201d\u2019)]?$/.test(text) || k === words.length - 1) { part.strong = k === words.length - 1 || !/[,\u060c]/.test(text.slice(-2)); part = null; }
    }
  });
  const words = [];
  for (const p of place(parts, runs)) {
    let at = p.start; const share = (p.end - p.start) / p.weight;
    for (const text of p.words) { const end = at + share * weight(text); words.push({ text, start: round(at), end: round(end), line: p.line, who: p.who }); at = end; }
  }
  const lines = script.lines.map((line, i) => { const mine = words.filter((w) => w.line === i), before = words.filter((w) => w.line < i).at(-1)?.end ?? 0; return { id: line.id ?? String(i + 1), who: line.who ?? null, say: line.say ?? '', start: mine[0]?.start ?? before, end: mine.at(-1)?.end ?? before }; });
  const mouths = rhubarb(wav, script.lines.map((l) => l.say ?? '').join('\n'), lines) ?? words.flatMap((w) => mouthsOf(w, loud, high));
  const timing = { script: mark(folder), own: true, duration: round(Math.max(seconds, words.at(-1).end + (script.end ?? 0.5))), lines, words, mouths };
  fs.writeFileSync(path.join(folder, 'timing.json'), JSON.stringify(timing, null, 1));
  return timing;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, recording] = process.argv.slice(2);
  if (!recording) { console.error('Usage: node engine/voice/own-voice.mjs <folder with script.json> <recording>'); process.exit(1); }
  const timing = await useRecording(path.resolve(folder), path.resolve(recording));
  console.log(`${timing.duration} s, ${timing.words.length} words, ${timing.mouths.length} mouth shapes`);
}
