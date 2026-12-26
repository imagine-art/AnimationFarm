// AI video by ImagineArt: the dialog, the price, the person's yes, and waiting for the clips.
// The key stays in its field. It is handed over when clips are made and is never stored or shown.
import * as reel from '../conductor.js';
import { $, openDialog } from './page.js';
import { wordsFor } from './words.js';

const LONGEST = 60; // seconds, so that a long script cannot run up a big bill
const LATER = 'You see the exact price before anything is spent.';
const money = ({ credits, dollars }) => `${credits} credits ($${dollars.toFixed(2)})`;

// style() answers the style that is being copied. onReady() runs when there is a key
export function startAiVideo({ box, style, onReady }) {
  const dialog = $('#studio');
  const key = $('#key');
  const retry = $('#retryfilm');
  const cost = (text) => ($('#cost').textContent = text);
  const tooLong = (seconds) => `AI video works up to ${LONGEST} seconds. Your script is about ${Math.round(seconds)}.`;

  let asked = 0;
  let shooting = false; // clips that were ordered can cost credits, even when somebody stops
  async function showPrice() {
    retry.hidden = true;
    const mine = ++asked;
    $('#usefilm').disabled = false;
    if (!box.asIs && reel.isIdea({ words: box.script })) return cost(LATER); // nobody knows its length yet
    const { duration } = box.board;
    $('#usefilm').disabled = duration > LONGEST;
    if (duration > LONGEST) return cost(tooLong(duration));
    cost('Checking the price');
    try {
      const shots = reel.shotsOf(box.board, await style());
      const { credits, dollars } = await reel.filmPrice(shots);
      if (mine !== asked) return;
      cost(
        credits === 0
          ? 'Enter a key from the original account to recover your clips without spending credits.'
          : `New clips cost about ${credits} credits, or $${dollars.toFixed(2)}. You see the final price before anything is spent.`,
      );
    } catch (error) {
      if (mine === asked)
        cost(wordsFor(error) ?? 'The price did not load. Check it on imagine.art before you continue.');
    }
  }
  function open(message, canRetry = false) {
    ++asked;
    retry.hidden = !canRetry;
    openDialog(dialog);
    return message ? cost(message) : showPrice();
  }
  function use() {
    if (!key.value.trim()) return key.focus();
    dialog.close();
    onReady();
  }
  $('#usefilm').addEventListener('click', use);
  retry.addEventListener('click', use);

  // Asks for a yes in our own dialog. Escape and No mean no.
  function mayWeSpend(price) {
    const question = $('#spend');
    $('#spendtext').textContent = `ImagineArt will use ${money(price)} from your account. Make the video?`;
    return new Promise((answer) => {
      question.returnValue = '';
      question.addEventListener('close', () => answer(question.returnValue === 'yes'), { once: true });
      question.showModal();
    });
  }

  function check({ duration }) {
    if (duration > LONGEST) throw Object.assign(new Error('too long'), { say: tooLong(duration) });
  }
  const warn = (e) => e.preventDefault(); // the browser asks before it closes the tab
  // Answers the film when the clips are ready, or null when the person said no.
  async function shoot({ board: made, say, signal }) {
    check(made); // again, because a voice can be slower than the first guess
    const shots = reel.shotsOf(made, await style());
    say('Checking the price');
    const price = await reel.filmPrice(shots, signal).catch((error) => {
      if (wordsFor(error)) throw error;
      throw Object.assign(new Error('Missing price'), {
        say: 'The price did not load. Check your connection and try again.',
      });
    });
    signal.throwIfAborted();
    if (price.credits > 0 && !(await mayWeSpend(price))) return null;
    signal.throwIfAborted();
    say(
      price.plan.some((clip) => clip.job)
        ? 'Picking up your clips from ImagineArt.'
        : 'ImagineArt is making your clips. This can take a few minutes.',
    );
    addEventListener('beforeunload', warn);
    shooting = true;
    $('#stop').hidden = false;
    try {
      return await reel.makeFilm(shots, {
        plan: price.plan,
        key: key.value.trim(),
        signal,
        onProgress: (k) => say(`Clips ready: ${Math.round(k * shots.length)} of ${shots.length}`),
      });
    } finally {
      removeEventListener('beforeunload', warn);
      shooting = false;
      $('#stop').hidden = true;
    }
  }

  return {
    check,
    open: () => open(),
    get ready() {
      return Boolean(key.value.trim());
    },
    shoot,
    get shooting() {
      return shooting;
    },
    // Opens the dialog again and says what went wrong.
    explain: (error) =>
      open(error.say ?? wordsFor(error, 'FILM_FAILED'), !error.say && error.code !== 'FILM_UNCERTAIN'),
  };
}
