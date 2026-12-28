#!/usr/bin/env node
// From story.json and scene.js to a finished video.
//   node studio/make.mjs ../examples/hiccup --sheet            three pictures of every shot on one sheet. Look at it first.
//   node studio/make.mjs ../examples/hiccup --still 3.2        one full picture at 3.2 seconds
//   node studio/make.mjs ../examples/hiccup --draft            the whole video, fast and grainy
//   node studio/make.mjs ../examples/hiccup                    the whole video
// If you stop it, run the same command again: finished frames are kept. --fresh starts over, --shot nerve does one shot again.
// --voice makes the voice again. --own uses your recordings in takes/, --silent makes no voice.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startStaticServer } from '../core/render/server.mjs';
import { launchHeadlessBrowser } from '../core/render/browser.mjs';

const args = process.argv.slice(2), has = (n) => args.includes('--' + n), get = (n) => (has(n) ? args[args.indexOf('--' + n) + 1] : null);
const project = path.resolve(args[0] ?? '');
if (!fs.existsSync(path.join(project, 'story.json'))) { console.error('Give the folder of a project, one with a story.json in it.'); process.exit(1); }
const engine = path.resolve(import.meta.dirname, '..');
const file = (...p) => path.join(project, ...p), out = (...p) => file('out', ...p);
const venv = path.join(engine, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const python = process.env.PYTHON ?? (fs.existsSync(venv) ? venv : 'python3');
const run = (cmd, list) => { const r = spawnSync(cmd, list, { stdio: ['ignore', 'inherit', 'pipe'] }); if (r.status !== 0) { console.error(String(r.stderr ?? r.error).slice(-1800)); process.exit(1); } };
fs.mkdirSync(out(), { recursive: true });

// 1. The voice. Only when the words changed.
const story = JSON.parse(fs.readFileSync(file('story.json'), 'utf8'));
const only = get('shot');
if (only && !story.shots.some((s) => s.id === only)) { console.error(`There is no shot "${only}". The shots are: ${story.shots.map((s) => s.id).join(', ')}.`); process.exit(1); }
const oneSpace = (text) => text.trim().split(/\s+/).join(' ');
const shotTimes = () => { try { return JSON.stringify(JSON.parse(fs.readFileSync(file('timing.json'), 'utf8')).shots); } catch { return null; } };
const spoken = JSON.stringify([story.voice, story.speed, story.shots.map((s) => [s.say, s.lead, s.hold])]);
const said = () => { try { const t = JSON.parse(fs.readFileSync(file('timing.json'), 'utf8')); return t.shots.length === story.shots.length && t.shots.every((s, i) => oneSpace(s.words.map((w) => w.text).join(' ')) === oneSpace(story.shots[i].say)) && (t.spoken ?? spoken) === spoken; } catch { return false; } };
if (has('voice') || has('own') || has('silent') || !said()) {
  const before = shotTimes();
  run(python, [path.join(import.meta.dirname, 'voice.py'), project, ...(has('own') ? ['--own'] : has('silent') ? ['--silent'] : [])]);
  const t = JSON.parse(fs.readFileSync(file('timing.json'), 'utf8'));
  fs.writeFileSync(file('timing.json'), JSON.stringify({ ...t, spoken }, null, 1));
  // Finished frames show the old times. Kept, they would run beside the new voice.
  if (shotTimes() !== before) for (const dir of ['frames', 'frames-draft']) fs.rmSync(out(dir), { recursive: true, force: true });
}
const timing = JSON.parse(fs.readFileSync(file('timing.json'), 'utf8'));

// 2. The pictures.
const fps = story.fps ?? 30, total = Math.round(timing.duration * fps);
const samples = get('samples') ?? (has('sheet') ? 10 : has('draft') ? 6 : 24);
const server = await startStaticServer({ extraMount: project }), browser = await launchHeadlessBrowser();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
let broken = null;
page.on('pageerror', (e) => { broken ??= e.stack ?? e.message; });
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) broken ??= m.text() + ' ' + (m.location().url ?? ''); });
page.on('response', (r) => { if (r.status() === 404 && !/favicon/.test(r.url())) broken ??= `Not found: ${new URL(r.url()).pathname}`; });
const stop = async (code = 0) => { await browser.close(); await server.close(); process.exit(code); };
const check = async () => { if (broken) { console.error('The page stopped: ' + broken.slice(0, 1500)); await stop(1); } };
await page.goto(`${server.baseUrl}/external/index.html?aspect=9:16&capture=1&samples=${samples}`);
for (let i = 0; i < 240 && !(await page.evaluate(() => window.READY === true)); i++) { await check(); await new Promise((r) => setTimeout(r, 250)); }
await check();
const shoot = async (t, to, quality = 94) => { await page.evaluate((s) => window.seekTo(s), t).catch((e) => { broken ??= e.message; }); await check(); await page.screenshot({ path: to, ...(to.endsWith('png') ? {} : { type: 'jpeg', quality }) }); };

if (has('still')) { await shoot(Number(get('still')), out(`still-${get('still')}.png`)); console.log(out(`still-${get('still')}.png`)); await stop(); }

if (has('sheet')) {
  const list = timing.shots.flatMap((s, i) => (only && story.shots[i].id !== only ? [] : [0.12, 0.5, 0.88].map((u) => s.start + (s.end - s.start) * u)));
  const dir = out('sheet');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const [i, t] of list.entries()) await shoot(t, path.join(dir, `${String(i).padStart(3, '0')}.jpg`), 88);
  run('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(dir, '%03d.jpg'), '-frames:v', '1', '-vf', `scale=270:-1,tile=${only ? 3 : 9}x${Math.ceil(list.length / (only ? 3 : 9))}:padding=6`, out('sheet.jpg')]);
  console.log(out('sheet.jpg'));
  await stop();
}

const frames = out(has('draft') ? 'frames-draft' : 'frames');
// Frames are numbered, not timed. At another fps, frame 60 belongs to another moment.
const madeAt = `${frames}.fps`;
const otherFps = fs.existsSync(madeAt) && fs.readFileSync(madeAt, 'utf8') !== String(fps);
if (has('fresh') || otherFps) fs.rmSync(frames, { recursive: true, force: true });
fs.mkdirSync(frames, { recursive: true });
fs.writeFileSync(madeAt, String(fps));
const again = only ? timing.shots[story.shots.findIndex((s) => s.id === only)] : null;
const began = Date.now();
let made = 0;
for (let i = 0; i < total; i++) {
  const f = path.join(frames, `${String(i).padStart(5, '0')}.jpg`), t = i / fps;
  if (fs.existsSync(f) && !(again && t >= again.start - 0.02 && t < again.end + 0.02)) continue;
  await shoot(t, f + '.part.jpg');
  fs.renameSync(f + '.part.jpg', f);
  if (++made % 60 === 0) console.log(`frame ${i + 1} of ${total}, ${((Date.now() - began) / made / 1000).toFixed(2)} s each`);
}
await browser.close();
await server.close();

// 3. The sound: voice, music from the engine's own synthesizer, and a sound on every hit.
const events = story.shots.flatMap((s, i) => (s.sfx ?? []).map(([sfx, word, gain]) => {
  const w = timing.shots[i].words.find((k) => k.text.toLowerCase().replace(/[^a-z0-9'-]/g, '') === String(word).toLowerCase());
  if (!w && typeof word !== 'number') throw new Error(`Shot "${s.id}" does not say "${word}".`);
  return { t: typeof word === 'number' ? timing.shots[i].start + word : Math.max(0, w.start - (sfx === 'riser' ? 0.5 : 0.02)), sfx, gain: gain ?? 0.5 };
}));
for (const s of timing.shots.slice(1)) events.push({ t: Math.max(0, s.start - 0.1), sfx: 'whoosh', gain: 0.16 });
fs.writeFileSync(out('events.json'), JSON.stringify(events));
run(python, [path.join(engine, 'core/audio/mix_master.py'), '--duration', String(timing.duration), '--bgm', story.music ?? 'docu_drone', '--bgm-gain', String(story.musicGain ?? 0.12), '--events-json', out('events.json'), '--voice', file('voice.wav'), '--out', out('mix.wav')]);
const video = out(`${story.id}${has('draft') ? '-draft' : ''}.mp4`);
run('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(frames, '%05d.jpg'), '-i', out('mix.wav'), '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', video]);
console.log(video);
