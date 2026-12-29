// Who turns an idea into a script. With an account, or with the AI of this browser, that happens by itself while the
// video is made. This dialog opens only when nobody can write yet.
import * as reel from '../conductor.js';
import { $, PAGES, copy, openDialog, wait } from './page.js';
import { pack, unpack } from './trip.js';
import { wordsFor } from './words.js';

const GETTING = {
  browser: 'Getting the AI of your browser ready,',
  computer: 'Downloading the free writer to this computer, once,',
};
const PATIENCE = 12_000; // milliseconds for better pictures. Without them the page keeps the ones that it found itself

// onReady() runs when somebody can write, or when the words are there, so that the video can go on
export function startWriter({ box, voice, music, captions, onReady }) {
  const dialog = $('#writer');
  const about = $('#writer .about');
  const introduction = about.textContent;
  const answer = $('#answer');
  const key = $('#writerkey');
  let account; // { service, key }. The key lives here and nowhere else, so it is gone with the tab
  let builtIn = 'unavailable'; // the AI inside this browser
  let computer = null; // the writer in the app on this computer: { state, mb }, or null on the website

  const hasComputer = () => Boolean(computer && computer.state !== 'none');

  function say(text) {
    $('#keysay').textContent = '';
    $('#writersay').textContent = text;
  }
  function show() {
    $('#req').textContent = reel.requestText({ topic: box.script });
    $('#topic').textContent = box.script;
    $('#ownai').hidden = $('#ownai-note').hidden = builtIn !== 'downloadable';
    const local = $('#where input:checked')?.value === 'local';
    $('#openrouter').hidden = $('#openrouter-note').hidden = local || location.protocol === 'file:';
    $('#withkey').hidden = $('#byhand').hidden = $('#writer-privacy').hidden = local;
    about.textContent = local ? 'Try the writer on this computer again, or use your own words.' : introduction;
    $('#use').classList.toggle('quiet', !answer.value.trim());
    const can = Boolean(account) || builtIn === 'available' || hasComputer(); // it only did not work this time
    $('#oncemore').hidden = !can;
    $('#openrouter').className = can ? 'mid quiet' : 'big';
    $('#copy').textContent = 'Copy the request';
    $('#connected').hidden = !account;
    const name = account?.service === 'deepseek' ? 'DeepSeek' : 'OpenRouter';
    $('#connected span').textContent = local ? `${name} is connected but idle.` : `${name} writes your scripts.`;
  }
  $('#where').addEventListener('change', show);
  function open(message = '') {
    show();
    say(message);
    if (!dialog.open) openDialog(dialog);
  }
  function ready() {
    dialog.close();
    show();
    onReady();
  }
  function useAccount(next) {
    account = next;
    show();
    box.refresh(); // the board says who writes, and what that costs
  }

  // ---------- an account, or the AI of this browser ----------
  $('#openrouter').addEventListener('click', async () => {
    try {
      const address = await reel.connect({ back: location.origin + location.pathname });
      const { board, look, from, script } = box;
      pack({
        script,
        board,
        look,
        from,
        voice: voice.picked,
        mood: music.mood,
        captions: captions.picked,
        endLine: $('#endline').checked,
      });
      location.assign(address);
    } catch (error) {
      open(wordsFor(error, 'AI_BUSY'));
    }
  });
  $('#usekey').addEventListener('click', () => {
    const secret = key.value.trim();
    if (!secret) return key.focus();
    key.value = '';
    useAccount({ service: 'deepseek', key: secret });
    ready();
  });
  key.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // or the same press would also hit the button that gets the focus next
    $('#usekey').click();
  });
  $('#ownai').addEventListener('click', () => {
    builtIn = 'available';
    ready();
  });
  $('#oncemore').addEventListener('click', ready);
  $('#disconnect').addEventListener('click', () => {
    useAccount(null);
    $('#options summary').focus();
  });
  reel.browserAi().then((state) => {
    builtIn = state;
    show();
    box.refresh();
  });
  async function lookForComputer() {
    if (PAGES) return; // the website never asks what runs on somebody's computer
    computer = await reel.computerAi();
    show();
    box.refresh();
  }
  lookForComputer();

  // ---------- without an account ----------
  answer.addEventListener('input', show);
  $('#copy').addEventListener('click', async (e) => {
    e.target.textContent = (await copy($('#req').textContent))
      ? 'Copied. Now paste it into a chat'
      : 'Select the text above and copy it';
  });
  $('#use').addEventListener('click', () => {
    const script = reel.cleanAnswer(answer.value);
    if (!script) return answer.focus(); // an empty answer never wipes the words on the board
    answer.value = '';
    box.setScript(script);
    box.asIs = true;
    ready();
  });
  $('#asis').addEventListener('click', () => {
    box.asIs = true;
    ready();
  });
  dialog.addEventListener('close', () => (key.value = ''));

  // ---------- back from OpenRouter, with or without a yes ----------
  const trip = unpack();
  const board = trip && reel.readDraft(trip.work.board);
  const cameBack = Boolean(board && typeof trip.work.script === 'string');
  if (cameBack) {
    const { work } = trip;
    box.board = board; // first, so that swapped pictures stay
    if (work.look) box.pick(work.look, work.from);
    box.setScript(work.script);
    voice.restore(work.voice);
    music.restore(work.mood);
    if (work.captions !== undefined) captions.restore(work.captions); // otherwise the style decides
    if (work.endLine === false) $('#endline').checked = false;
  }
  async function finish({ url }) {
    const coming = reel.finishConnect({ url });
    if (!cameBack) return coming.catch(() => {});
    const mine = { service: 'openrouter', key: coming };
    const said = new URL(url).searchParams;
    if (said.has('code')) {
      useAccount(mine);
      onReady();
    }
    try {
      const secret = await coming;
      if (secret) mine.key = secret;
      else open();
    } catch (error) {
      if (said.has('code')) return; // write() hears the same error, and says it
      open(wordsFor(error, 'AI_BUSY'));
    }
  }
  // The Back button can bring the page back as it was. Then nothing has to wait for us any more.
  addEventListener('pageshow', (e) => e.persisted && unpack() && reel.finishConnect({ url: location.href }));

  return {
    cameBack: Boolean(trip),
    resume: () => trip && finish(trip), // once the rest of the board is there
    open,
    canUse: (engine) =>
      account?.service === engine ||
      (engine === 'browser-ai' && builtIn === 'available') ||
      (engine === 'computer-ai' && hasComputer()),
    get computer() {
      return computer;
    },
    get signedIn() {
      return account ? [account.service] : [];
    },
    // The AI of the browser can need a large download. That one asks first.
    get missing() {
      return [...(builtIn === 'available' ? [] : ['browser-ai']), ...(hasComputer() ? [] : ['computer-ai'])];
    },
    // Puts the script on the board, with pictures that fit it. Answers false when there is none, and then it says why.
    async write({ engine, signal, progress }) {
      // A connected account may be idle when the person chose Only this computer.
      const service = engine === 'browser-ai' ? 'browser' : engine === 'computer-ai' ? 'computer' : engine;
      const online = account?.service === engine ? account : null;
      const getting = GETTING[service];
      const onProgress = (k) => k < 1 && !signal.aborted && progress(getting, k);
      $('#stop').hidden = false;
      try {
        await write({ service, online, signal, onProgress });
        return true;
      } catch (error) {
        if (!signal.aborted) explain(error, online);
        return false;
      } finally {
        $('#stop').hidden = true;
        lookForComputer(); // it may have arrived now, or be gone
      }
    },
  };

  // The page says it in its own words. What the service answered is never shown or logged, it could hold the key.
  function explain(error, online) {
    const typed = online?.service === 'deepseek';
    if (online && (['WRITER_KEY', 'NO_BALANCE'].includes(error.code) || typeof online.key === 'object'))
      useAccount(null);
    box.open();
    open(wordsFor(error, 'AI_BUSY'));
    if (account || !typed) return;
    $('#withkey').open = true;
    $('#keysay').textContent = $('#writersay').textContent; // beside the field for the key
    $('#writersay').textContent = '';
    key.focus();
  }
  async function write({ service, online, onProgress, signal }) {
    const secret = await online?.key; // right after OpenRouter it can still be on its way
    const script = await reel.writeScript({ topic: box.script, service, key: secret, onProgress, signal });
    signal.throwIfAborted();
    box.setScript(script);
    box.asIs = true;
    if (!online) return;
    const picking = reel.betterPictures({ script, service, key: secret, signal });
    const found = await Promise.race([picking.catch(() => {}), wait(PATIENCE)]);
    signal.throwIfAborted();
    if (found) box.usePictures(found);
  }
}
