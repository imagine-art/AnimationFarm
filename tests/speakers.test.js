// Conversations: who says what in a script, and what that does to the storyboard, a link, a draft and the voices.
import assert from 'node:assert/strict';
import test from 'node:test';
import { heroOf } from '../src/modules/draw/cast.js';
import { beforeOf } from '../src/modules/draw/spots.js';
import { isDraft } from '../src/modules/drafts/index.js';
import {
  carryPictures,
  checkBoard,
  conversationOf,
  fitTurns,
  planScenes,
  saidIn,
  speakersOf,
} from '../src/modules/plan/index.js';
import { storyboard } from '../src/modules/save/storyboard.js';
import { fromLink, toLink } from '../src/modules/share/index.js';
import { timeLines } from '../src/modules/timing/index.js';
import { canRead, speak } from '../src/modules/voice/index.js';

const SCRIPT = 'Anna: Why do cats purr? I never knew.\nBen: Nobody is quite sure!\nAnna: The dog runs home.';
const vocabulary = { cat: [], dog: [], rocket: [] };

const NAMES = {
  'two names': [SCRIPT, ['Anna', 'Ben']],
  'capitals do not matter': ['ANNA: Hi.\nBen: Hello.\nAnna: Bye.', ['ANNA', 'Ben']],
  'names of more words, and with marks': [
    "Dr. O'Neil: Hi.\nMary-Jane Smith: Hello.",
    ["Dr. O'Neil", 'Mary-Jane Smith'],
  ],
  'remarks after the name': ['Anna (laughing): Hi.\nBen: Hello.', ['Anna', 'Ben']],
  'stars from an AI chat': ['**Anna:** Hi.\n**Ben**: Hello.', ['Anna', 'Ben']],
  'other alphabets, and a wide colon': ['小明：你好。\n小红：再见。', ['小明', '小红']],
  Hindi: ['अन्ना: नमस्ते।\nबेन: अलविदा।', ['अन्ना', 'बेन']],
  'a word with a colon that comes once': [
    'Anna: Hi.\nBen: Hello.\nRemember: be kind.\nAnna: Yes.\nBen: Bye.',
    ['Anna', 'Ben'],
  ],
  'one name': ['Anna: Hi.\nAnna: Bye.', null],
  'three people': ['Anna: Hi.\nBen: Hi.\nCy: Hi.\nAnna: Bye.\nBen: Bye.\nCy: Bye.', null],
  'an ordinary script': ['Coffee has a fake key. It jams the lock.\nThe signal never lands.', null],
  'times and addresses': ['10:30 is early.\nhttps://a.example is a site.\nhttp://b.example too.', null],
  'a name without words': ['Anna:\nBen:', null],
  'a whole sentence before a colon': ['This is what she said to me: go.\nAnd this is what I said then: no.', null],
};
for (const [name, [script, speakers]] of Object.entries(NAMES))
  test(`who talks: ${name}`, () => assert.deepEqual(speakersOf(script), speakers));

test('a conversation keeps every word, without the names', () => {
  assert.deepEqual(conversationOf(SCRIPT), {
    speakers: ['Anna', 'Ben'],
    lines: ['Why do cats purr?', 'I never knew.', 'Nobody is quite sure!', 'The dog runs home.'],
    owners: [0, 0, 1, 0],
  });
  // An opening line belongs to the first one, and a line without a name to whoever spoke last.
  const { lines, owners } = conversationOf('Cats.\n\nBen: One.\nTwo, and\nthree.\nAnna (sad): Remember: be kind.');
  assert.deepEqual(lines, ['Cats.', 'One.', 'Two, and three.', 'Remember: be kind.']);
  assert.deepEqual(owners, [0, 0, 0, 1]);
  assert.equal(conversationOf('Coffee has a fake key.'), null);
});

test('a long conversation never joins the lines of two people, and says how many lines are left out', () => {
  const turns = Array.from({ length: 50 }, (_, i) => `Line ${i}.`);
  const alternating = fitTurns({ lines: turns, owners: turns.map((_, i) => i % 2) });
  assert.equal(alternating.lines.length, 40);
  assert.equal(alternating.dropped, 10);
  assert.deepEqual(alternating.owners.slice(-2), [0, 1]);

  const pairs = fitTurns({ lines: turns, owners: turns.map((_, i) => Math.floor(i / 2) % 2) });
  assert.equal(pairs.dropped, 0);
  assert.equal(pairs.lines.join(' '), turns.join(' '), 'nothing is lost');
  let at = 0;
  for (const [i, line] of pairs.lines.entries())
    for (const part of line.match(/Line \d+\./g)) {
      assert.equal(part, turns[at]);
      assert.equal(pairs.owners[i], Math.floor(at++ / 2) % 2, `${part} has the wrong voice`);
    }
});

const planned = () => planScenes({ ...conversationOf(SCRIPT), vocabulary });
function boardOf(plan = planned()) {
  const { duration, scenes } = timeLines({ lines: plan.scenes.map((s) => s.line) });
  return { ...plan, duration, scenes: plan.scenes.map((s, i) => ({ ...s, ...scenes[i] })) };
}

test('everybody keeps their own side, also when a picture is carried over', () => {
  const plan = planned();
  assert.deepEqual(plan.speakers, ['Anna', 'Ben']);
  assert.deepEqual(
    plan.scenes.map((s) => [s.speaker, s.actors[0].at]),
    [
      [0, 'left'],
      [0, 'left'],
      [1, 'right'],
      [0, 'left'],
    ],
  );
  const old = planScenes({ script: 'Nobody is quite sure!', vocabulary }).scenes;
  old[0].props = [{ icon: 'rocket', at: 'left', size: 'm', motion: 'pop' }];
  const [, , ben] = carryPictures({ oldScenes: old, newScenes: plan.scenes });
  assert.equal(ben.props[0].icon, 'rocket');
  assert.equal(ben.actors[0].at, 'right');
  assert.equal(saidIn(plan, ben), 'Ben: Nobody is quite sure!');
  assert.equal(saidIn({}, { line: 'Hi.' }), 'Hi.');
});

test('a script that is not a conversation gets the same storyboard as before', () => {
  const plan = planScenes({ script: SCRIPT, vocabulary });
  assert.equal('speakers' in plan, false);
  assert.ok(plan.scenes.every((scene) => !('speaker' in scene)));
  assert.equal(plan.scenes[0].line, 'Anna: Why do cats purr?');
});

test('a storyboard from outside needs two names, and a known speaker in every scene', () => {
  const board = boardOf();
  const { ok, board: read } = checkBoard(structuredClone(board));
  assert.equal(ok, true);
  assert.deepEqual(read.speakers, ['Anna', 'Ben']);
  assert.deepEqual(
    read.scenes.map((s) => s.speaker),
    [0, 0, 1, 0],
  );
  const refused = (change) => assert.equal(checkBoard(change(structuredClone(board))).ok, false);
  refused((b) => ({ ...b, speakers: ['Anna'] }));
  refused((b) => ({ ...b, speakers: ['Anna', 7] }));
  refused((b) => ({ ...b, speakers: undefined }));
  refused((b) => ((b.scenes[0].speaker = 2), b));
  refused((b) => (delete b.scenes[0].speaker, b));
});

test('a link says that the script is a conversation, and other links stay as they were', async () => {
  const link = { script: SCRIPT, look: 'paper', swaps: [] };
  assert.deepEqual(await fromLink(await toLink({ ...link, talk: true })), { ...link, talk: true });
  assert.equal(await toLink({ ...link, talk: false }), await toLink(link));
  assert.equal('talk' in (await fromLink(await toLink(link))), false);
});

test('a draft can hold a conversation and its second voice, and an older one has neither', () => {
  const draft = { version: 1, script: SCRIPT, look: null, mood: 'auto', from: null, swaps: [], endLine: true };
  assert.equal(isDraft(draft), true);
  assert.equal(isDraft({ ...draft, talk: true, voice: 'builtin/af_bella', partner: 'builtin/am_fenrir' }), true);
  assert.equal(isDraft({ ...draft, talk: 'yes' }), false);
  assert.equal(isDraft({ ...draft, partner: 7 }), false);
});

test('each voice reads its own lines, one voice after the other, and the clips keep the order of the script', async (t) => {
  const before = { ...globalThis };
  t.after(() => Object.assign(globalThis, { fetch: before.fetch, OfflineAudioContext: before.OfflineAudioContext }));
  const asked = [];
  globalThis.fetch = async (_, { body }) => {
    const { voice, text } = JSON.parse(body);
    asked.push(`${voice}: ${text}`);
    return { ok: true, arrayBuffer: async () => `${voice}: ${text}` };
  };
  // trim() has nothing to cut from a clip without samples, so it comes back as it is.
  globalThis.OfflineAudioContext = class {
    decodeAudioData = async (said) => ({
      said,
      duration: 1,
      length: 100,
      sampleRate: 100,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(0),
    });
  };
  const voice = { kind: 'local', id: 'one', partner: { kind: 'local', id: 'two' } };
  const progress = [];
  const read = (lines, owners) => speak({ lines, owners, voice, onProgress: (k) => progress.push(k) });
  const clips = await read(['First.', 'Second.', 'Third.', 'Second.'], [0, 1, 0, 0]);
  assert.deepEqual(asked, ['one: First.', 'one: Third.', 'one: Second.', 'two: Second.']);
  assert.deepEqual(
    clips.map(({ audio }) => audio.said),
    ['one: First.', 'two: Second.', 'one: Third.', 'one: Second.'],
  );
  assert.deepEqual(progress, [0.25, 0.5, 0.75, 1]);
  await read(['First.', 'Second.'], [0, 1]);
  assert.equal(asked.length, 4, 'unchanged lines are not read again');
  await read(['First.', 'Second.'], [1, 1]);
  assert.deepEqual(asked.slice(4), ['two: First.'], 'another voice has to read it again');
});

test('both voices have to know the language', () => {
  const [builtin, local] = [
    { kind: 'builtin', id: 'a' },
    { kind: 'local', id: 'b' },
  ];
  const text = 'یہ اچھی ہے۔';
  assert.equal(canRead({ text, voice: { ...local, partner: local } }), true);
  assert.equal(canRead({ text, voice: { ...local, partner: builtin } }), false);
});

test('the second person is always the other character, and arrives without a walk', () => {
  for (const kind of ['toy', 'clay', 'paper'])
    for (const title of ['Coffee', 'Why do cats purr?', '猫'])
      assert.notEqual(heroOf(kind, title, 0), heroOf(kind, title, 1));
  assert.equal(heroOf('paper', 'Coffee'), heroOf('paper', 'Coffee', 0));
  const board = planned();
  assert.equal(beforeOf(board, 0), undefined);
  assert.equal(beforeOf(board, 1), board.scenes[0]);
  assert.equal(beforeOf(board, 2), undefined);
});

test('the storyboard sheet names whoever speaks, as plain text', async (t) => {
  t.after(() => delete globalThis.document);
  const canvas = () => ({ getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,AA==' });
  globalThis.document = { createElement: canvas };
  const board = { ...boardOf(), speakers: ['<i>Anna', 'Ben'] };
  const work = { width: 1, height: 1, drawFrame() {}, signal: new AbortController().signal, onProgress() {} };
  const html = await (await storyboard({ board, ...work })).text();
  assert.match(html, /<b>&lt;i&gt;Anna:<\/b> Why do cats purr\?/);
  assert.match(html, /<b>Ben:<\/b> Nobody is quite sure!/);
});
