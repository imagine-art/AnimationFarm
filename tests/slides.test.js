// A reel as picture slides: the words that have to fit, the ZIP and the PDF.
import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';
import { fitWords, wrapWords } from '../src/modules/draw/slide-words.js';
import { pdfOf } from '../src/modules/save/pdf.js';
import { SHAPES, slideName, slides } from '../src/modules/save/slides.js';
import { crc32, zipOf } from '../src/modules/save/zip.js';

const measureAt = (size) => (text) => [...text].length * size * 0.55;
const read = async (blob) => Buffer.from(await blob.arrayBuffer());
const picture = (...bytes) => new Blob([Uint8Array.from(bytes)], { type: 'image/jpeg' });

test('no word of a line gets lost, whatever its length or alphabet', () => {
  const bare = (text) => text.replace(/\s/g, '');
  for (const text of [
    'Cats sleep.',
    'A cat saves its energy for the short moments when it has to run after a mouse. '.repeat(3),
    'a'.repeat(240),
    '猫は一日の大半を寝て過ごし、短い狩りのために力をためています。'.repeat(4),
    'القطط تنام طوال اليوم لأنها تحب الشمس.',
    'See https://example.com/a/very/long/address/that/goes/on/and/on/and/on/for/ever for more.',
  ]) {
    const { size, lines } = fitWords(text, 88, measureAt);
    assert.equal(bare(lines.join('')), bare(text));
    assert.ok(size >= 26 && size <= 88);
    for (const line of lines) assert.ok(measureAt(size)(line) <= 940 + size, line);
    assert.ok(lines.length * size * 1.12 <= 310, `${lines.length} lines of ${size}`);
  }
});

test('short words are big, and long ones only as small as they have to be', () => {
  assert.deepEqual(fitWords('Cats sleep.', 88, measureAt), { size: 88, lines: ['Cats sleep.'] });
  const long = fitWords('word '.repeat(40).trim(), 88, measureAt);
  assert.ok(long.size < 60 && long.size > 30);
});

test('two lines are about equally long, and a comma never starts one', () => {
  const { lines } = fitWords('That is why your cat ignores you.', 88, (size) => (text) => text.length * size * 0.36);
  assert.deepEqual(lines, ['That is why your', 'cat ignores you.']);
  for (const line of wrapWords('猫は寝る、犬は走る、鳥は歌う。', (text) => text.length * 235))
    assert.doesNotMatch(line, /^[、。]/);
});

test('the ZIP holds every picture under its name, byte for byte', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const files = [
    { name: slideName('cats', 0), blob: picture(1, 2, 3) },
    { name: 'café-02.jpg', blob: picture(...Buffer.alloc(300, 7)) },
  ];
  const zip = await read(await zipOf(files));
  let at = zip.readUInt32LE(zip.length - 6);
  assert.equal(zip.readUInt16LE(zip.length - 12), 2);
  assert.equal(at + zip.readUInt32LE(zip.length - 10), zip.length - 22);
  for (const { name, blob } of files) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    const length = zip.readUInt16LE(at + 28);
    assert.equal(zip.toString('utf8', at + 46, at + 46 + length), name);
    const local = zip.readUInt32LE(at + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + zip.readUInt16LE(local + 26);
    const data = zip.subarray(start, start + zip.readUInt32LE(at + 24));
    assert.deepEqual(data, await read(blob));
    assert.equal(zip.readUInt32LE(at + 16), zlib.crc32(data));
    at += 46 + length;
  }
});

test('the PDF has one page for each picture, and its table points at every object', async () => {
  const pictures = [picture(0xff, 0xd8, 1), picture(0xff, 0xd8, 2, 3)];
  const file = await pdfOf({ pictures, width: 1080, height: 1350, title: 'Café (猫)' });
  assert.equal(file.type, 'application/pdf');
  const pdf = (await read(file)).toString('latin1');
  assert.match(pdf, /^%PDF-1\.4\n/);
  assert.match(pdf, /\/Count 2 \/Kids \[4 0 R 7 0 R\]/);
  assert.equal(pdf.match(/\/MediaBox \[0 0 1080 1350\]/g).length, 2);
  assert.ok(pdf.includes(`/Title <FEFF${Buffer.from('Café (猫)', 'utf16le').swap16().toString('hex')}>`));
  const table = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(table, table + 4), 'xref');
  const starts = [...pdf.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map(([, start]) => Number(start));
  assert.equal(starts.length, 9);
  starts.forEach((start, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj\n`, start)));
  assert.ok(pdf.includes('/Length 4 >>\nstream\n\xff\xd8\x02\x03\nendstream'));
});

function canvases(t) {
  const original = globalThis.document;
  globalThis.document = {
    createElement() {
      const canvas = {
        getContext: () => ({ canvas, drawImage: (source, x, y) => (canvas.shows = `${source.shows}@${y}`) }),
        toBlob: (done) => done(new Blob([canvas.shows])),
      };
      return canvas;
    },
  };
  t.after(() => (globalThis.document = original));
}
const scene = (start, line) => ({ start, dur: 4, line, props: [] });
const board = { duration: 10, scenes: [scene(0, 'One.'), scene(4, 'Two.'), scene(8, 'Three.')] };

test('only the chosen scenes become slides, counted again, from a settled moment before the end', async (t) => {
  canvases(t);
  const shown = [];
  const pictures = await slides({
    board,
    scenes: [0, 2],
    shape: 'post',
    width: 1080,
    height: 1920,
    drawFrame: (ctx, time) => (ctx.canvas.shows = `${time}`),
    drawWords: (ctx, { scene, number, of }) => (ctx.canvas.shows += ` ${scene.line} ${number}/${of}`),
    signal: new AbortController().signal,
    onSlide: (blob, number) => shown.push(number),
  });
  assert.deepEqual(shown, [0, 2]);
  const top = -SHAPES.post.top;
  assert.deepEqual(await Promise.all(pictures.map((one) => one.text())), [
    `3 One. 1/2@${top}`,
    `9.5 Three. 2/2@${top}`,
  ]);
});

test('a change while the slides are being made stops them', async (t) => {
  canvases(t);
  const job = new AbortController();
  const drawFrame = (ctx, time) => time > 4 && job.abort();
  const onSlide = () => {};
  const work = slides({
    board,
    scenes: [0, 1, 2],
    shape: 'full',
    drawFrame,
    drawWords() {},
    signal: job.signal,
    onSlide,
  });
  await assert.rejects(work, { name: 'AbortError' });
});
