// Job: keep one editor draft in this browser across tabs and restarts.
// The draft is local. It is never sent anywhere.
const DB = 'animationfarm-drafts';
const STORE = 'drafts';
const KEY = 'active';
const VERSION = 1;
const TTL = 30 * 24 * 60 * 60 * 1000; // 30 days
const OLD_KEY = 'pedia.draft';

const isOne = (item) => ['category', 'creator'].includes(item?.kind) && /^[a-z]{2}_[a-z2-7]{26}$/.test(item?.id ?? '');

export const isDraft = (work) =>
  work?.version === VERSION &&
  typeof work.script === 'string' &&
  work.script.length > 0 &&
  (work.look === null || typeof work.look === 'string') &&
  typeof work.mood === 'string' &&
  (work.from === null || isOne(work.from)) &&
  Array.isArray(work.swaps) &&
  work.swaps.every(
    (swap) =>
      Array.isArray(swap) &&
      swap.length === 3 &&
      Number.isInteger(swap[0]) &&
      Number.isInteger(swap[1]) &&
      (swap[2] === null || typeof swap[2] === 'string'),
  ) &&
  (work.captions === false ||
    (work.captions !== null && typeof work.captions === 'object' && !Array.isArray(work.captions))) &&
  typeof work.endLine === 'boolean';

export function swapsOf(script, board, { makeBoard, isOwnName }) {
  const own = makeBoard(script).board;
  return board.scenes.flatMap((scene, i) => {
    const original = own.scenes[i];
    if (original?.line !== scene.line) return [];
    const changes = scene.props.flatMap(({ icon }, slot) =>
      original.props[slot]?.icon === icon || isOwnName(icon) ? [] : [[i, slot, icon]],
    );
    if (original.props.length > scene.props.length) changes.push([i, 1, null]);
    return changes;
  });
}

export function applySwaps(board, swaps, check, { hasPicture, putPicture, timedScene, loadPictures, picturesIn }) {
  let dropped = false;
  for (const [index, slot, icon] of swaps) {
    if (!board.scenes[index]) continue;
    if (check && icon !== null && !hasPicture(icon)) dropped = true;
    else board.scenes[index] = timedScene(putPicture({ scene: board.scenes[index], index, slot, icon }));
  }
  loadPictures(picturesIn(board.scenes));
  return dropped;
}

export function draftOf({ script, look, from, board, mood, captions, endLine }, tools) {
  return {
    version: VERSION,
    script,
    look: look ?? null,
    from: from && from.kind && from.id ? { kind: from.kind, id: from.id } : null,
    mood,
    swaps: board ? swapsOf(script, board, tools) : [],
    captions: captions ? (tools.captionStyle(captions) ?? false) : false,
    endLine: Boolean(endLine),
  };
}

export function draftBoard(draft, tools) {
  const { board } = tools.makeBoard(draft.script);
  return { board, dropped: applySwaps(board, draft.swaps ?? [], true, tools) };
}

function open() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no-indexeddb'));
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run(mode, work) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        let result;
        const request = work(tx.objectStore(STORE));
        if (request) request.onsuccess = () => (result = request.result);
        tx.oncomplete = () => {
          db.close();
          resolve(result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

const fresh = (record) => record && record.version === VERSION && Date.now() - record.updatedAt <= TTL;

export async function read() {
  try {
    const record = await run('readonly', (store) => store.get(KEY));
    if (!record) return null;
    if (!fresh(record) || !isDraft(record.draft)) {
      await remove();
      return null;
    }
    return record.draft; // ← return the inner draft, not the wrapper
  } catch {
    return null;
  }
}

export async function write(draft) {
  if (!isDraft(draft)) return false;
  const record = { id: KEY, version: VERSION, updatedAt: Date.now(), draft };
  try {
    await run('readwrite', (store) => store.put(record));
    return true;
  } catch {
    return false;
  }
}

export async function remove() {
  try {
    await run('readwrite', (store) => store.delete(KEY));
    return true;
  } catch {
    return false;
  }
}

export const cleanup = async () => {
  await read();
};

// Old sessionStorage draft from before this change. Read once, then delete.
export async function takeSessionDraft() {
  try {
    const old = JSON.parse(sessionStorage.getItem(OLD_KEY));
    if (!old || typeof old.script !== 'string' || typeof old.mood !== 'string') {
      sessionStorage.removeItem(OLD_KEY);
      return null;
    }
    sessionStorage.removeItem(OLD_KEY);
    const draft = {
      version: VERSION,
      script: old.script,
      look: typeof old.look === 'string' ? old.look : null,
      from: isOne(old.from) ? { kind: old.from.kind, id: old.from.id } : null,
      mood: old.mood,
      swaps: [],
      captions: false,
      endLine: true,
    };
    return isDraft(draft) ? draft : null;
  } catch {
    return null;
  }
}
