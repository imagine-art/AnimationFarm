// Puts pictures into one ZIP in the browser. They are small already, so they go in as they are.
const DATE = 0x5c21; // 1 January 2026, so that the same pictures always give the same file
const UTF8 = 0x0800;
const VERSION = 20;

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});
export function crc32(bytes) {
  let sum = ~0;
  for (const byte of bytes) sum = TABLE[(sum ^ byte) & 255] ^ (sum >>> 8);
  return ~sum >>> 0;
}

// [size in bytes, value] pairs, lowest byte first
function pack(...fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(view.buffer);
}

// files: [{ name, blob }]
export async function zipOf(files) {
  const parts = [];
  const index = [];
  let at = 0;
  let listed = 0;
  for (const { name, blob } of files) {
    const data = new Uint8Array(await blob.arrayBuffer());
    const path = new TextEncoder().encode(name);
    // Both headers share these: version, flags, method, time, date, checksum, two sizes, two lengths.
    const about = pack(
      ...[VERSION, UTF8, 0, 0, DATE].map((value) => [2, value]),
      ...[crc32(data), data.length, data.length].map((value) => [4, value]),
      ...[path.length, 0].map((value) => [2, value]),
    );
    parts.push(pack([4, 0x04034b50]), about, path, data);
    const entry = [
      pack([4, 0x02014b50], [2, VERSION]),
      about,
      pack(...[0, 0, 0].map((value) => [2, value]), [4, 0], [4, at]),
      path,
    ];
    index.push(...entry);
    listed += entry.reduce((sum, { length }) => sum + length, 0);
    at += 4 + about.length + path.length + data.length;
  }
  const count = files.length;
  const end = pack([4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, listed], [4, at], [2, 0]);
  return new Blob([...parts, ...index, end], { type: 'application/zip' });
}
