// Job: remember what someone saved and opened. It stays in this browser and goes nowhere else.
// An item is { kind: 'category' or 'creator', id, name, colours }.
// A draft is what somebody was writing on the board: { script, look, mood, voice, from }. look can be null, and
// from is the { kind, id } that they copy. It goes when the tab closes.
// keepDraft(work)   draft() => work or null
// toggle(item) => is it saved now   isSaved(item)   saved() => [item]   opened(item)   recent() => [item], the latest first
const KEYS = { saved: 'pedia.saved', recent: 'pedia.recent' };
const MOST = { saved: 500, recent: 8 };

const isOne = (item) => ['category', 'creator'].includes(item?.kind) && /^[a-z]{2}_[a-z2-7]{26}$/.test(item.id);
const isItem = (item) =>
  isOne(item) &&
  typeof item.name === 'string' &&
  Array.isArray(item.colours) &&
  item.colours.every((colour) => /^#[0-9A-F]{6}$/.test(colour));

function read(list) {
  try {
    const items = JSON.parse(localStorage.getItem(KEYS[list]));
    return Array.isArray(items) ? items.filter(isItem) : [];
  } catch {
    return []; // storage is off, or something else wrote there
  }
}
function write(list, items) {
  try {
    localStorage.setItem(KEYS[list], JSON.stringify(items.slice(0, MOST[list])));
    return true;
  } catch {
    return false;
  }
}
const small = ({ kind, id, name, colours }) => ({ kind, id, name, colours });
const without = (list, { id }) => read(list).filter((item) => item.id !== id);

const DRAFT = 'pedia.draft';
export function keepDraft({ script, look, mood, voice, from }) {
  try {
    if (script) sessionStorage.setItem(DRAFT, JSON.stringify({ script, look, mood, voice, from }));
    else sessionStorage.removeItem(DRAFT);
  } catch {
    // storage is off or full, so there is no draft
  }
}
export function draft() {
  try {
    const work = JSON.parse(sessionStorage.getItem(DRAFT));
    if (typeof work?.script !== 'string' || typeof work.mood !== 'string') return null;
    const { script, look, mood, voice, from } = work;
    return {
      script,
      look: typeof look === 'string' ? look : null,
      mood,
      voice: typeof voice === 'string' ? voice : undefined,
      from: isOne(from) ? from : null,
    };
  } catch {
    return null;
  }
}

export const saved = () => read('saved');
export const recent = () => read('recent');
export const isSaved = ({ id }) => saved().some((item) => item.id === id);
export function toggle(item) {
  const was = isSaved(item);
  const worked = write('saved', was ? without('saved', item) : [small(item), ...saved()]);
  return worked ? !was : was;
}
export const opened = (item) => write('recent', [small(item), ...without('recent', item)]);
