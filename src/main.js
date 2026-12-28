// Starts the page. Each part of it is a file in src/ui/, and all of them work through conductor.js.
import { startAiVideo } from './ui/ai-video.js';
import { startAsk } from './ui/ask.js';
import { startCaptions } from './ui/captions.js';
import { startGuide } from './ui/guide.js';
import { startMusic } from './ui/music.js';
import { LOOKS, startBox } from './ui/box.js';
import { startDraft } from './ui/draft.js';
import { allowCores, watchForTouch } from './ui/cores.js';
import { startDesktop } from './ui/desktop.js';
import { $, announceProgress, screen, show } from './ui/page.js';
import { startResult } from './ui/result.js';
import { startShell } from './ui/shell.js';
import { startSource } from './ui/source.js';
import { startVoice } from './ui/voice.js';
import { startWriter } from './ui/writer.js';

watchForTouch();
const front = startShell();
front.catch((error) => console.error(error)); // the board works without the directory
const isLink = () => location.hash.startsWith('#r=');
const isStart = () => location.hash.startsWith('#m='); // from Create video in the directory
if (isLink()) show('making'); // so that the empty box does not flash before a shared reel

let ask; // starts last, because it asks all the others
const box = startBox({
  onMake: create,
  onChange: () => (voice.explain(), ask?.refresh()),
  audio: () => voice.chosen?.audio,
});
const music = startMusic({ look: () => box.look ?? LOOKS[0].id });
let creation = 0;
const voice = startVoice({
  script: () => box.script,
  onChange: box.refresh,
  beforeRecord() {
    creation++; // a pending Create must not interrupt a new recording
    music.stop();
  },
});
const writer = startWriter({ box, voice, music, onReady: create }); // before anything waits, because it empties the address bar after OpenRouter
const video = startAiVideo({ box, style: () => style, onReady: create });
const captions = startCaptions();
const result = startResult({ box, voice, video, music, captions, writer });
ask = startAsk({ box, voice, music, captions, writer });
let style; // a promise of the style that is being copied
const source = startSource({ box, front, onStyle: (coming) => ask.follow((style = coming)) });
startGuide();
const openDesktop = startDesktop({ box, source, music, voice, captions });

// Create video. The style says what has to happen. The person is asked only for what nobody else can give: the words, an
// account when a style can't do without one, and a yes before anything costs money.
async function create() {
  const mine = ++creation;
  music.stop();
  voice.stopSample();
  const plan = await ask.plan();
  if (!plan || mine !== creation) return;
  if (!plan.here) return openDesktop(plan.mode);
  if (plan.engineOf('clip') && !video.ready) return video.open();
  const writes = plan.engineOf('write');
  if (writes && !writer.canUse(writes)) return writer.open();
  if (!(await heard(mine))) return;
  result.make({ write: writes });
}
// Someone's own audio is heard before the reel is made, so that the captions follow its words. If that fails, they are
// estimated. Answers false when somebody pressed Create again, Stop, or left in the meantime.
async function heard(mine) {
  const words = 'Listening to your recording';
  const listening = voice.heard((k) => {
    $('#say').textContent = `${words} ${Math.round(k * 100)}%`;
    announceProgress(words, k);
  });
  if (!listening) return true;
  show('making');
  $('#stop').hidden = false; // the editor keeps listening, and the captions follow the words next time
  await listening;
  $('#stop').hidden = true;
  return mine === creation && screen() === 'making';
}

// Somebody wrote the words on the homepage. The address is cleared, so that loading the page again doesn't undo later
// changes.
async function openStart() {
  const start = await box.startFrom(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
  if (!start) return;
  music.restore(start.mood);
  if (start.styled) captions.restore(start.captions); // otherwise the style decides
  $('#endline').checked = start.endLine;
  const picked = new URLSearchParams(location.search).get('voice');
  if (picked === '' || picked?.startsWith('builtin/')) voice.restore(picked);
  if (document.body.dataset.state !== 'write') show('write');
}
async function openLink() {
  if (isStart()) return openStart();
  if (isLink()) {
    if (await result.openLink(location.hash)) return;
    history.replaceState(null, '', location.pathname + location.search); // a broken link is a normal editor
  }
  if (document.body.dataset.state === 'making') show('write');
}
const FONTS = ['90px "Patrick Hand"', '800 90px Gabarito', '60px Silkscreen']; // the reels draw with these
await Promise.allSettled(FONTS.map((font) => document.fonts.load(font)));
box.begin();
const started = isStart(); // loading the page once more would lose the script
await openLink();
const cameEmpty = !started && !isLink() && !writer.cameBack;
await startDraft({ box, music, voice, captions, resume: cameEmpty });
await source.begin();
writer.resume();
addEventListener('hashchange', openLink); // a link pasted into a page that is already open
window.ready = true;
// Not while developing: the helper would stay behind and answer for other projects on the same address.
// And not after OpenRouter, because it can load the page once more, and the key would be gone.
if (import.meta.env.PROD && !isLink() && !started && !writer.cameBack) allowCores();
