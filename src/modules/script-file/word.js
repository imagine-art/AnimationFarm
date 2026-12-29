// The words of a Word document (.docx). It is a ZIP with XML in it, and the browser can unpack both parts itself.
const MOST = 40 * 1024 * 1024; // bytes after unpacking, so that a small file cannot fill the memory
const MAIN =
  /xmlns:([\w-]+)="(?:http:\/\/schemas\.openxmlformats\.org|http:\/\/purl\.oclc\.org\/ooxml)\/wordprocessingml\/(?:2006\/)?main"/;
const text = (bytes) =>
  new TextDecoder(bytes[0] === 0xff ? 'utf-16le' : bytes[0] === 0xfe ? 'utf-16be' : 'utf-8').decode(bytes);

// Bytes => text with an empty line between paragraphs, or null when the ZIP holds no Word document.
export async function wordsOfDocument(bytes) {
  const files = list(bytes);
  // A document says where its words are. Nearly always that is word/document.xml.
  const links = files.has('_rels/.rels') ? text(await unpack(bytes, files.get('_rels/.rels'))) : '';
  const link = links.match(/<Relationship\b[^>]*\/officeDocument"[^>]*>/)?.[0];
  const place = link?.match(/\bTarget="\/?([^"]+)"/)?.[1] ?? 'word/document.xml';
  if (!files.has(place)) return null;
  const xml = text(await unpack(bytes, files.get(place)));
  const prefix = xml.match(MAIN)?.[1];
  return prefix ? words(xml, prefix) : null;
}

// ---------- the ZIP ----------
function list(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This ZIP has no end');
  const files = new Map();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('This ZIP is damaged');
    const [name, extra, note] = [28, 30, 32].map((place) => view.getUint16(at + place, true));
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), {
      packed: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      from: view.getUint32(at + 42, true),
    });
    at += 46 + name + extra + note;
  }
  return files;
}

async function unpack(bytes, { packed, size, from }) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (view.getUint32(from, true) !== 0x04034b50) throw new Error('This ZIP is damaged');
  const start = from + 30 + view.getUint16(from + 26, true) + view.getUint16(from + 28, true);
  const data = bytes.subarray(start, start + size);
  if (packed === 0) return data;
  if (packed !== 8) throw new Error('This ZIP is packed in a way that we cannot read');
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    length += value.length;
    if (length > MOST) {
      reader.cancel().catch(() => {});
      throw new Error('This document is too long');
    }
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

// ---------- the words ----------
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const letter = (code) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '');
const unescape = (value) =>
  value.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name) =>
    name ? (NAMED[name] ?? all) : letter(hex ? parseInt(hex, 16) : Number(number)),
  );

// Goes through the tags in order. These parts are not on the page: text that was moved away, how it
// looked before a change, and the second copy of a
// text box for old programs. Deleted text and field codes have a tag of their own, so they are never in it.
function words(xml, w) {
  const skipped = new Set([`${w}:moveFrom`, `${w}:rPrChange`, 'mc:Fallback']);
  const tags = /<(\/?)([\w:.-]+)((?:"[^"]*"|'[^']*'|[^<>"'])*?)(\/?)>([^<]*)/g;
  let result = '';
  let run = ''; // the words of one piece with the same formatting
  let hidden = false;
  let inside = 0; // how deep in a skipped part
  for (const [, close, name, rest, alone, after] of xml.matchAll(tags)) {
    if (skipped.has(name) && !alone) inside += close ? -1 : 1;
    if (inside || !name.startsWith(`${w}:`)) continue;
    const tag = name.slice(w.length + 1);
    if (tag === 'r') {
      if (!hidden) result += run;
      run = '';
      hidden = false;
    } else if (tag === 'p' && close) result += '\n\n';
    else if (close) continue;
    else if (tag === 't' && !alone) run += unescape(after);
    else if (tag === 'tab') run += ' ';
    else if (tag === 'br' || tag === 'cr') run += '\n';
    else if (tag === 'noBreakHyphen') run += '-';
    else if (tag === 'vanish') hidden = !/val="(?:0|false|off)"/.test(rest);
  }
  return result;
}
