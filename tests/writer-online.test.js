// Writing with an online AI, against pretend services. No test here talks to a real one.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  browserAi,
  connect,
  finishConnect,
  pickPictures,
  requestText,
  writeScript,
} from '../src/modules/writer/index.js';

const KEY = 'sk-or-secret-123';
const ADDRESS = {
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
};
const says = (content) => Response.json({ choices: [{ message: { role: 'assistant', content } }] });
const ask = (service, more) => writeScript({ topic: 'black holes', service, key: KEY, ...more });
const code = (wanted) => (error) => {
  assert.equal(error.code, wanted);
  assert.ok(!`${error.message}${error.stack}${error.cause ?? ''}`.includes(KEY), 'the key is not in the error');
  return true;
};
// answer() gives a Response or throws. Every request that was sent is in the list that comes back.
function pretend(t, answer) {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent.push({ url, ...init, body: JSON.parse(init.body) });
    return answer(sent.length, init);
  });
  return sent;
}

for (const service of ['openrouter', 'deepseek'])
  test(`${service} gets the request and the key, and its answer comes back clean`, async (t) => {
    const sent = pretend(t, () => says('Here is your script:\n1. **What is a black hole?**\n2. A star fell in.'));
    assert.equal(await ask(service), 'What is a black hole?\nA star fell in.');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, ADDRESS[service]);
    assert.equal(sent[0].method, 'POST');
    assert.equal(sent[0].headers.authorization, `Bearer ${KEY}`);
    assert.equal(sent[0].body.model, { openrouter: 'openrouter/free', deepseek: 'deepseek-flash' }[service]);
    assert.deepEqual(sent[0].body.messages, [{ role: 'user', content: requestText({ topic: 'black holes' }) }]);
  });

test('a refused key, an empty account, a busy service and a lost connection each have their own code', async (t) => {
  const cases = {
    401: 'WRITER_KEY',
    403: 'WRITER_KEY',
    402: 'NO_BALANCE',
    429: 'BUSY',
    500: 'BUSY',
    503: 'BUSY',
    400: 'BUSY',
  };
  for (const [status, wanted] of Object.entries(cases)) {
    t.mock.restoreAll();
    pretend(t, () => Response.json({ error: { message: `Your api key ${KEY} is wrong` } }, { status }));
    await assert.rejects(ask('deepseek'), code(wanted), status);
  }
  t.mock.restoreAll();
  pretend(t, () => {
    throw new TypeError(`Failed to fetch ${KEY}`);
  });
  await assert.rejects(ask('openrouter'), code('OFFLINE'));
});

test('an error inside a normal answer is still an error', async (t) => {
  let body = { error: { code: 429, message: 'slow down' } };
  pretend(t, () => Response.json(body));
  await assert.rejects(ask('openrouter'), code('BUSY'));
  body = { choices: [{ finish_reason: 'error', error: { code: 502 }, message: { content: 'Why do' } }] };
  await assert.rejects(ask('openrouter'), code('BUSY'));
});

test('an empty or odd answer is refused', async (t) => {
  const odd = [
    () => says(''),
    () => says('```\n```'),
    () => says(null),
    () => says({ text: 'no' }),
    () => Response.json({}),
    () => Response.json(null),
    () => new Response('<html>Sign in to this network</html>'),
  ];
  pretend(t, (n) => odd[n - 1]());
  for (const _ of odd) await assert.rejects(ask('openrouter'), code('NO_ANSWER'));
});

test('what an AI thinks before it answers is not part of the script', async (t) => {
  pretend(t, () => says('<think>They want [8] lines.\nOK.</think>\n\nWhy do cats purr?'));
  assert.equal(await ask('openrouter'), 'Why do cats purr?');
});

test('no answer in 60 seconds is an error, also when the answer has begun', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const never = (signal) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
  const stuck = { ok: true, status: 200 };
  pretend(t, (n, { signal }) => (n === 1 ? never(signal) : { ...stuck, json: () => never(signal) }));
  for (const _ of [1, 2]) {
    const answer = assert.rejects(ask('openrouter'), code('TOO_SLOW'));
    await new Promise(setImmediate);
    t.mock.timers.tick(59_000);
    await new Promise(setImmediate);
    t.mock.timers.tick(1_000);
    await answer;
  }
});

test('stopping is not a failure of the service', async (t) => {
  const stop = new AbortController();
  pretend(t, (_, { signal }) => {
    stop.abort();
    throw signal.reason;
  });
  await assert.rejects(ask('openrouter', { signal: stop.signal }), { name: 'AbortError' });
});

test('something that cannot be a key is refused before anything is sent', async (t) => {
  const sent = pretend(t, () => says('no'));
  for (const key of ['', 'my key', 'sk-“quotes”', 'a\nb'])
    await assert.rejects(ask('deepseek', { key }), code('WRITER_KEY'));
  assert.deepEqual(sent, []);
});

// ---------- connecting OpenRouter ----------
function pretendTab(t) {
  const kept = new Map();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const value = {
    getItem: (name) => kept.get(name) ?? null,
    setItem: (name, text) => kept.set(name, text),
    removeItem: (name) => kept.delete(name),
  };
  Object.defineProperty(globalThis, 'sessionStorage', { value, configurable: true });
  t.after(() =>
    before ? Object.defineProperty(globalThis, 'sessionStorage', before) : delete globalThis.sessionStorage,
  );
  return kept;
}
const BACK = 'https://imagine-art.github.io/AnimationFarm/';

test('connecting follows PKCE with S256, and the secret half never leaves in the address', async (t) => {
  const kept = pretendTab(t);
  const sent = pretend(t, () => Response.json({ key: KEY, user_id: 'x' }));
  const address = new URL(await connect({ back: BACK }));
  assert.equal(address.origin + address.pathname, 'https://openrouter.ai/auth');
  assert.equal(address.searchParams.get('callback_url'), BACK);
  assert.equal(address.searchParams.get('code_challenge_method'), 'S256');
  const state = address.searchParams.get('state');
  assert.ok(state.length >= 32);

  assert.equal(await finishConnect({ url: `${BACK}?code=one-time&state=${state}` }), KEY);
  assert.equal(sent[0].url, 'https://openrouter.ai/api/v1/auth/keys');
  assert.equal(sent[0].headers.authorization, undefined);
  const { code: given, code_verifier: verifier, code_challenge_method: method } = sent[0].body;
  assert.deepEqual([given, method], ['one-time', 'S256']);
  assert.match(verifier, /^[\w-]{43,128}$/);
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), address.searchParams.get('code_challenge'));
  assert.ok(!address.href.includes(verifier));
  assert.equal(kept.size, 0, 'nothing is kept');
});

test('two connections never use the same secrets', async (t) => {
  pretendTab(t);
  const [a, b] = [new URL(await connect({ back: BACK })), new URL(await connect({ back: BACK }))];
  for (const name of ['code_challenge', 'state']) assert.notEqual(a.searchParams.get(name), b.searchParams.get(name));
});

test('a code from somebody else is never used', async (t) => {
  const kept = pretendTab(t);
  const sent = pretend(t, () => Response.json({ key: KEY }));
  await assert.rejects(finishConnect({ url: `${BACK}?code=foreign` }), code('NOT_CONNECTED')); // we never asked
  for (const end of ['', '&state=', '&state=wrong']) {
    await connect({ back: BACK });
    await assert.rejects(finishConnect({ url: `${BACK}?code=foreign${end}` }), code('NOT_CONNECTED'));
    assert.equal(kept.size, 0);
  }
  assert.deepEqual(sent, []);
});

test('coming back without a yes gives no key and is not an error', async (t) => {
  const kept = pretendTab(t);
  for (const end of ['', '?error=access_denied']) {
    await connect({ back: BACK });
    assert.equal(await finishConnect({ url: BACK + end }), null);
    assert.equal(kept.size, 0);
  }
});

test('a broken OpenRouter record cannot start a request, and is forgotten', async (t) => {
  const kept = pretendTab(t);
  const sent = pretend(t, () => Response.json({ key: KEY }));
  for (const bad of ['bad JSON', '{}', '{"state":"missingsecret"}']) {
    kept.set('arf-openrouter', bad);
    await assert.rejects(finishConnect({ url: `${BACK}?code=x&state=missingsecret` }), code('NOT_CONNECTED'));
    assert.equal(kept.size, 0);
  }
  assert.deepEqual(sent, []);
});

test('a refused code, an odd answer and another error are errors', async (t) => {
  pretendTab(t);
  let answer = () => Response.json({ error: 'Invalid code' }, { status: 403 });
  pretend(t, () => answer());
  const finish = async () => {
    const { searchParams } = new URL(await connect({ back: BACK }));
    return finishConnect({ url: `${BACK}?code=x&state=${searchParams.get('state')}` });
  };
  await assert.rejects(finish(), code('NOT_CONNECTED'));
  answer = () => Response.json({ key: 7 });
  await assert.rejects(finish(), code('NOT_CONNECTED'));
  answer = () => Response.json({ key: '' });
  await assert.rejects(finish(), code('NOT_CONNECTED'));
  answer = () => Response.json({}, { status: 500 });
  await assert.rejects(finish(), code('BUSY'));
  await connect({ back: BACK });
  await assert.rejects(finishConnect({ url: `${BACK}?error=server_error` }), code('NOT_CONNECTED'));
});

// ---------- pictures ----------
const LINES = ['Coffee wakes you up.', 'Your brain gets a message.', 'Good night.'];
const NAMES = ['coffee', 'brain', 'flask', 'moon'];
const pick = (service = 'openrouter') => pickPictures({ lines: LINES, names: NAMES, service, key: KEY });

test('the AI picks pictures, and names that do not exist are dropped', async (t) => {
  const answer = '```json\n[["coffee","mug","coffee"],["brain","flask","moon"],"moon"]\n```';
  const sent = pretend(t, () => says(answer));
  assert.deepEqual(await pick(), [['coffee'], ['brain', 'flask'], ['moon']]);
  const [{ content }] = sent[0].body.messages;
  assert.match(content, /1\. Coffee wakes you up\.\n2\. Your brain gets a message\.\n3\. Good night\./);
  assert.match(content, /coffee, brain, flask, moon/);
});

test('an answer about pictures that does not fit the lines is refused', async (t) => {
  const odd = ['No.', '[["coffee"]]', '{"a":["coffee"]}', '[["coffee"],["brain"],["moon"]', '[]', ''];
  pretend(t, (n) => says(odd[n - 1]));
  for (const _ of odd) await assert.rejects(pick('deepseek'), code('NO_ANSWER'));
});

test('strange items in the list are dropped', async (t) => {
  pretend(t, () => says('[[7,null,{"a":1}],null,["__proto__","constructor","moon"]]'));
  assert.deepEqual(await pick(), [[], [], ['moon']]);
});

// ---------- the AI inside the browser ----------
function pretendBrowserAi(t, value) {
  globalThis.LanguageModel = value;
  t.after(() => delete globalThis.LanguageModel);
}

test('the built-in AI is offered only when it is there or can be downloaded', async (t) => {
  assert.equal(await browserAi(), 'unavailable');
  let state;
  pretendBrowserAi(t, { availability: async () => state });
  for (const [is, wanted] of Object.entries({
    available: 'available',
    downloadable: 'downloadable',
    downloading: 'unavailable',
    unavailable: 'unavailable',
    'something new': 'unavailable',
  })) {
    state = is;
    assert.equal(await browserAi(), wanted);
  }
  LanguageModel.availability = async () => {
    throw new Error('no');
  };
  assert.equal(await browserAi(), 'unavailable');
});

test('the built-in AI writes, tells how far its download is, and is closed again', async (t) => {
  const steps = [];
  let closed = 0;
  pretendBrowserAi(t, {
    async create({ monitor }) {
      const news = new EventTarget();
      monitor(news);
      news.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded: 0.4 }));
      return { prompt: async (text) => `Sure:\n- ${text.split('\n')[0]}`, destroy: () => closed++ };
    },
  });
  const script = await writeScript({ topic: 'tea', service: 'browser', onProgress: (k) => steps.push(k) });
  assert.equal(script, 'Write the spoken script for a 30 second vertical video about: tea.');
  assert.deepEqual(steps, [0.4]);
  assert.equal(closed, 1);
});

test('when the built-in AI fails there is a plain code, and stopping stays stopping', async (t) => {
  let closed = 0;
  let prompt = async () => {
    throw new DOMException('too long', 'QuotaExceededError');
  };
  pretendBrowserAi(t, { create: async () => ({ prompt: (...all) => prompt(...all), destroy: () => closed++ }) });
  await assert.rejects(writeScript({ topic: 'tea', service: 'browser' }), code('NO_ANSWER'));
  const stop = new AbortController();
  prompt = async (_, { signal }) => {
    stop.abort();
    signal.throwIfAborted();
  };
  await assert.rejects(writeScript({ topic: 'tea', service: 'browser', signal: stop.signal }), { name: 'AbortError' });
  assert.equal(closed, 2);
});

test('a missing key never sends a topic, and a writer cannot echo a key into the reel', async (t) => {
  const sent = pretend(t, () => says(`Your key is ${KEY}.`));
  for (const key of [undefined, null, '', ' ', {}, 'bad\nkey']) {
    await assert.rejects(ask('deepseek', { key }), code('WRITER_KEY'));
  }
  assert.equal(sent.length, 0);
  await assert.rejects(ask('deepseek'), code('NO_ANSWER'));
});

test('the writer on this computer works in Safari, which cannot loop over a stream', async (t) => {
  const loop = Object.getOwnPropertyDescriptor(ReadableStream.prototype, Symbol.asyncIterator);
  delete ReadableStream.prototype[Symbol.asyncIterator];
  t.after(() => {
    Object.defineProperty(ReadableStream.prototype, Symbol.asyncIterator, loop);
  });
  // The parts of the answer are cut in the middle of a line, and in the middle of a letter.
  const bytes = new TextEncoder().encode('{"progress":0.5}\n{"progress":1}\n{"text":"Café cats purr."}\n');
  const accent = bytes.indexOf(0xc3) + 1;
  t.mock.method(globalThis, 'fetch', async () => {
    const parts = [bytes.slice(0, 7), bytes.slice(7, accent), bytes.slice(accent)];
    return new Response(
      new ReadableStream({
        pull: (stream) => (parts.length ? stream.enqueue(parts.shift()) : stream.close()),
      }),
    );
  });
  const heard = [];
  const script = await ask('computer', { onProgress: (k) => heard.push(k) });
  assert.equal(script, 'Café cats purr.');
  assert.deepEqual(heard, [0.5, 1]);
});
