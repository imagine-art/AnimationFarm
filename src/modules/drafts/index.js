// One browser-local editor draft. API keys and generated project assets never cross the storage boundary.
const DB = 'animationfarm-drafts';
const STORE = 'drafts';
const KEY = 'active';
const VERSION = 1;
const DB_VERSION = 2;
const TTL = 30 * 24 * 60 * 60 * 1000;
const SESSION = 'pedia.draft';

const isSource = (item) => ['category', 'creator'].includes(item?.kind) && /^[a-z]{2}_[a-z2-7]{26}$/.test(item.id);
const name = (value) => typeof value === 'string' && /^[a-z0-9-]{1,60}$/.test(value);
const isSwap = (swap) =>
  Array.isArray(swap) &&
  swap.length === 3 &&
  Number.isInteger(swap[0]) &&
  swap[0] >= 0 &&
  swap[0] < 40 &&
  [0, 1].includes(swap[1]) &&
  ((name(swap[2]) && !swap[2].startsWith('own-')) || (swap[1] === 1 && swap[2] === null));

export const isDraft = (work) =>
  work?.version === VERSION &&
  typeof work.script === 'string' &&
  Boolean(work.script.trim()) &&
  (work.look === null || name(work.look)) &&
  typeof work.mood === 'string' &&
  (work.from === null || isSource(work.from)) &&
  (work.voice === undefined || typeof work.voice === 'string') &&
  (work.pictures === undefined || typeof work.pictures === 'boolean') &&
  (work.asIs === undefined || typeof work.asIs === 'boolean') &&
  (work.cuts === undefined || work.cuts === 2) &&
  Array.isArray(work.swaps) &&
  work.swaps.length <= 80 &&
  work.swaps.every(isSwap) &&
  (work.captions === undefined ||
    work.captions === false ||
    (work.captions?.constructor === Object && Object.entries(work.captions).flat().every(name))) &&
  (work.recording === undefined ||
    (work.look === 'film' &&
      Array.isArray(work.recording) &&
      work.recording.length > 0 &&
      work.recording.length <= 40 &&
      work.recording.every((s) => Number.isFinite(s) && s > 0 && s <= 180))) &&
  typeof work.endLine === 'boolean';

function settings({ script, look, from, mood, voice, recording, asIs, swaps = [], cuts, pictures, captions, endLine }) {
  return {
    version: VERSION,
    script,
    look: look ?? null,
    mood,
    voice,
    recording,
    asIs: asIs === true,
    from: isSource(from) ? { kind: from.kind, id: from.id } : null,
    swaps,
    cuts,
    pictures: pictures === true,
    captions,
    endLine: endLine !== false,
  };
}

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Draft storage is busy'));
  });
}

// Submit saves and clears in order, including a Clear pressed while a save is still in flight.
let connection;
async function run(work) {
  try {
    const db = await (connection ??= open());
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      let answer;
      const request = work(tx.objectStore(STORE), (value) => (answer = value));
      tx.oncomplete = () => resolve(answer ?? request.result ?? null);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    connection = undefined; // a private window or a full disk must not break the editor
    return undefined;
  }
}

export const fresh = (record, now = Date.now()) =>
  record?.version === VERSION &&
  Number.isFinite(record.updatedAt) &&
  record.updatedAt <= now &&
  now - record.updatedAt < TTL &&
  isDraft(record.draft);

export async function keepDraft(work, media) {
  const draft = work && settings(work);
  if (draft && !isDraft(draft)) return;
  const record = draft && { id: KEY, version: VERSION, updatedAt: Date.now(), draft };
  // A refresh can happen before IndexedDB commits. A null record means Clear is still to take effect.
  const snapshot = JSON.stringify(record);
  try {
    sessionStorage.setItem(SESSION, snapshot);
  } catch {
    // IndexedDB may still be available.
  }
  const saved = await run((store, done) => {
    if (!record) return store.delete(KEY);
    if (media !== undefined) return store.put({ ...record, media });
    const previous = store.get(KEY);
    previous.onsuccess = () => {
      const write = store.put({ ...record, media: previous.result?.media });
      write.onsuccess = () => done(true);
    };
    return previous;
  });
  // Leave the snapshot for reload only if this write failed or is still pending.
  try {
    if (saved !== undefined && sessionStorage.getItem(SESSION) === snapshot) sessionStorage.removeItem(SESSION);
  } catch {
    // The tab may have storage disabled.
  }
  return !record || saved !== undefined;
}

function takeSession() {
  try {
    const raw = sessionStorage.getItem(SESSION);
    if (raw === null) return;
    sessionStorage.removeItem(SESSION);
    const record = JSON.parse(raw);
    if (record === null) return null;
    if (fresh(record)) return record.draft;
    // Previous versions saved the words and choices directly in the tab.
    if (record.version === undefined && isDraft(settings(record))) return settings(record);
  } catch {
    // Ignore an unreadable snapshot and try the durable draft.
  }
}

export async function draft() {
  const live = takeSession();
  if (live !== undefined) {
    await keepDraft(live);
    if (!live) return null;
    const record = await run((store) => store.get(KEY));
    return { ...live, media: fresh(record) ? record.media : undefined };
  }
  const record = await run((store) => {
    const request = store.get(KEY);
    request.onsuccess = () => {
      if (request.result && !fresh(request.result)) store.delete(KEY);
    };
    return request;
  });
  return fresh(record) ? { ...record.draft, media: record.media } : null;
}
