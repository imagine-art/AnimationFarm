// The words of a script out of Word documents, text files and subtitles.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { openScript } from '../src/modules/script-file/index.js';

const open = async (content, name = 'script') => openScript(new File([content], name));
const words = async (content) => (await open(content)).text;
const refused = (content, code) => assert.rejects(open(content), { code });

// ---------- Word ----------
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const page = (body, { w = 'w', space = W } = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?><${w}:document xmlns:${w}="${space}"><${w}:body>${body}</${w}:body></${w}:document>`;
const p = (...runs) => `<w:p>${runs.join('')}</w:p>`;
const r = (text, look = '') => `<w:r>${look}<w:t xml:space="preserve">${text}</w:t></w:r>`;
// streamed: the sizes stand behind the data, the way many programs write a ZIP
function zip(files, { store = false, note = '', streamed = false } = {}) {
  const parts = [];
  const index = [];
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = store ? Buffer.from(content) : zlib.deflateRawSync(content);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(store ? 0 : 8, 8);
    if (!streamed) head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(name.length, 26);
    head.writeUInt16LE(4, 28); // an extra field that is only here
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(store ? 0 : 8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    index.push(entry, Buffer.from(name));
    const local = [head, Buffer.from(name), Buffer.alloc(4), data, ...(streamed ? [Buffer.alloc(16)] : [])];
    parts.push(...local);
    at += local.reduce((sum, part) => sum + part.length, 0);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  end.writeUInt16LE(note.length, 20);
  return Buffer.concat([...parts, ...index, end, Buffer.from(note)]);
}
const word = (body, options) => zip({ 'word/document.xml': page(body) }, options);

test('a real document gives its paragraphs, lists, tables and every language', async () => {
  const bytes = fs.readFileSync(path.join(import.meta.dirname, 'documents/purr.docx')); // saved by LibreOffice
  assert.deepEqual(await open(bytes), {
    text: [
      'Why cats purr',
      'Cats purr when they are happy & calm. It costs < 5 joules.',
      'They also purr\nwhen they hurt.',
      'First, listen.',
      'Then, wait.',
      'One cell.',
      'Two cell.',
      'چائے کیوں؟ 猫はなぜ鳴く。',
    ].join('\n\n'),
    cut: false,
  });
});

test('a word that is cut into pieces stays one word, and marks are read', async () => {
  const body =
    p(r('Cof'), r('fee', '<w:rPr><w:b/></w:rPr>'), r(' wakes'), '<w:r><w:tab/><w:t>you</w:t></w:r>') +
    p(
      r('5 &lt; 6 &amp;amp; &#8220;so&#x201D; &#x1F600;'),
      '<w:r><w:br/><w:t>well</w:t><w:noBreakHyphen/><w:t>known</w:t></w:r>',
    );
  assert.equal(await words(word(body)), 'Coffee wakes you\n\n5 < 6 &amp; “so” 😀\nwell-known');
});

test('words that are not on the page are left out', async () => {
  const body =
    p(
      r('Keep.'),
      `<w:del w:id="1"><w:r><w:delText>deleted</w:delText></w:r></w:del>`,
      `<w:moveFrom w:id="2">${r('moved')}</w:moveFrom>`,
      `<w:ins w:id="3">${r(' Added.')}</w:ins>`,
      '<w:r><w:instrText>PAGE</w:instrText></w:r>',
      r('hidden', '<w:rPr><w:vanish/></w:rPr>'),
      r(' Shown.', '<w:rPr><w:vanish w:val="0"/></w:rPr>'),
      r(' Was hidden.', '<w:rPr><w:rPrChange w:id="4"><w:rPr><w:vanish/></w:rPr></w:rPrChange></w:rPr>'),
    ) +
    '<w:p/>' +
    p(
      '<w:r><mc:AlternateContent><mc:Choice><w:txbxContent>',
      p(r('Box.')),
      '</w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent>',
      p(r('Box.')),
      '</w:txbxContent></mc:Fallback></mc:AlternateContent></w:r>',
      r('End.'),
    );
  assert.equal(await words(word(body)), 'Keep. Added. Shown. Was hidden.\n\nBox.\n\nEnd.');
});

test('every way to write the ZIP and the names in it works', async () => {
  const body = p(r('Hello there.'));
  for (const options of [{}, { store: true }, { streamed: true }, { note: 'made by hand' }])
    assert.equal(await words(word(body, options)), 'Hello there.', JSON.stringify(options));
  const strict = 'http://purl.oclc.org/ooxml/wordprocessingml/main';
  const other = page(body.replaceAll('w:', 'x:'), { w: 'x', space: strict });
  assert.equal(await words(zip({ 'word/document.xml': other })), 'Hello there.');
  const type = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
  for (const target of ['word/document2.xml', '/word/document2.xml']) {
    const links = `<Relationships><Relationship Id="1" Type="${type}" Target="${target}"/></Relationships>`;
    assert.equal(await words(zip({ '_rels/.rels': links, 'word/document2.xml': page(body) })), 'Hello there.');
  }
});

test('a damaged document says so, and a document that unpacks to far too much stops early', async () => {
  const good = word(p(r('Hello there.')));
  for (const cut of [30, good.length - 30, good.length - 5]) await refused(good.subarray(0, cut), 'SCRIPT_UNREADABLE');
  const bent = Buffer.from(good);
  bent.fill(0xff, 55, 90);
  await refused(bent, 'SCRIPT_UNREADABLE');
  const huge = zip({ 'word/document.xml': Buffer.alloc(300 * 1024 * 1024, ' ') });
  const started = performance.now();
  await refused(huge, 'SCRIPT_UNREADABLE');
  assert.ok(performance.now() - started < 3000);
});

// ---------- text ----------
test('text comes back in every way that programs save it', async () => {
  const script = 'Größe zählt.\nDie Katze schläft.';
  const wide = Buffer.from(script, 'utf16le');
  for (const bytes of [
    Buffer.from(script),
    Buffer.from('\ufeff' + script),
    Buffer.from('\ufeff' + script, 'utf16le'),
    Buffer.from('\ufeff' + script, 'utf16le').swap16(),
    wide,
    Buffer.from(wide).swap16(),
    Buffer.from(script, 'latin1'),
    Buffer.from(script.replace('\n', '\r\n')),
    Buffer.from(script.replace('\n', '\r')),
  ])
    assert.equal(await words(bytes), script, bytes.toString('hex', 0, 12));
  assert.equal(await words(Buffer.from([0x93, 0x48, 0x69, 0x94, 0x20, 0x80, 0x35])), '“Hi” €5'); // old Windows
  assert.equal(await words('چائے کیوں؟\n猫はなぜ鳴く。'), 'چائے کیوں؟\n猫はなぜ鳴く。');
});

test('spaces and empty lines are tidied, and the words are not touched', async () => {
  assert.equal(await words('  One.  \n\n\n\n Two\tis\u00a0here.\u2028Three. \n'), 'One.\n\nTwo is here.\nThree.');
  assert.equal(await words('# 1. *Not* changed <b> &amp; 3 --> 4'), '# 1. *Not* changed <b> &amp; 3 --> 4');
});

test('a very long text keeps its start, up to a whole word', async () => {
  const long = 'The dog runs home. '.repeat(10_000);
  const { text, cut } = await open(long);
  assert.equal(cut, true);
  assert.ok(text.length <= 100_000 && text.length > 99_900);
  assert.ok(long.startsWith(text + ' '));
  const { text: emoji } = await open('x' + '😀'.repeat(60_000) + 'word');
  assert.ok(emoji.isWellFormed());
});

test('files of another kind and empty files say what is wrong', async () => {
  await refused('%PDF-1.7 words', 'SCRIPT_KIND');
  await refused('{\\rtf1 words}', 'SCRIPT_KIND');
  await refused(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]), 'SCRIPT_KIND');
  await refused(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), 'SCRIPT_KIND');
  await refused('<!DOCTYPE html><p>Hi</p>', 'SCRIPT_KIND');
  await refused(zip({ 'photo.txt': 'words' }), 'SCRIPT_KIND');
  await refused(zip({ 'xl/workbook.xml': '<workbook/>' }), 'SCRIPT_KIND');
  for (const empty of ['', ' \n\n', '...', '\ufeff', word('<w:p/>'), '1\n00:00:01,000 --> 00:00:02,000\n\n'])
    await refused(empty, 'SCRIPT_EMPTY');
  await assert.rejects(openScript({ size: 26 * 1024 * 1024 }), { code: 'SCRIPT_TOO_BIG' });
  const gone = { size: 1, arrayBuffer: () => Promise.reject(new Error('gone')) };
  await assert.rejects(openScript(gone), { code: 'SCRIPT_UNREADABLE' });
});

// ---------- subtitles ----------
test('SRT gives sentences, without numbers, times and formatting', async () => {
  const srt = [
    '1', '00:00:00,000 --> 00:00:01,500', 'The dog and', '<i>Ben</i> ran home.', '',
    '2', '00:00:01,500 --> 00:00:03,000 X1:40 X2:600', '{\\an8}It was 1990', '',
    '3', '00:00:03,000 --> 00:00:04,000', 'and', '7', 'cats <3 slept.', '4', '00:00:04,000 --> 00:00:05,000',
    '- Really?', '- Yes!', '',
  ]; // prettier-ignore
  const said = 'The dog and Ben ran home.\nIt was 1990 and 7 cats <3 slept.\nReally?\nYes!';
  for (const end of ['\n', '\r\n', '\r']) assert.equal(await words(srt.join(end)), said);
  assert.equal(await words('\ufeff' + srt.join('\n')), said);
});

test('VTT leaves out its header, notes, styles, names and marks', async () => {
  const vtt = [
    'WEBVTT Kind: captions', '', 'STYLE', '::cue { color: red }', '', 'NOTE', 'Not this', '',
    'intro', '00:01.000 --> 00:02.000 align:start', '<v Anna>Tom &amp; I<00:00:01.500><c> ran</c>', '',
    'NOTE nor this', '', '01:00:02.000 --> 01:00:03.000', 'home.', '',
  ]; // prettier-ignore
  assert.equal(await words(vtt.join('\n')), 'Tom & I ran home.');
});

test('live captions that repeat a line say it once, and a real repeat inside a cue stays', async () => {
  const cue = (n, ...lines) => [`${n}`, `00:00:0${n},000 --> 00:00:0${n + 1},000`, ...lines, ''].join('\n');
  assert.equal(await words(cue(1, 'so today') + '\n' + cue(2, 'so today', 'we cook')), 'so today we cook');
  const live = [
    ['00:00:01,000 --> 00:00:03,000', 'so today'],
    ['00:00:03,000 --> 00:00:03,010', 'so today'],
    ['00:00:03,010 --> 00:00:05,000', 'so today\nwe cook'],
    ['00:00:05,000 --> 00:00:05,010', 'we cook'],
    ['00:00:05,010 --> 00:00:07,000', 'we cook\neggs.'],
  ];
  assert.equal(
    await words(live.map((lines, i) => [i + 1, ...lines, ''].join('\n')).join('\n')),
    'so today we cook eggs.',
  );
  assert.equal(await words(cue(1, 'No.', 'No.')), 'No.\nNo.');
  assert.equal(await words(cue(1, 'No.') + '\n' + cue(2, 'No.')), 'No.\nNo.');
});
