// Job: put files into one ZIP, without a program that the computer may not have.
// In:  [{ path, data }]   Out: a Buffer. The same files always give the same bytes, so the date is fixed.
import { crc32, deflateRawSync } from 'node:zlib';

const DATE = 0x5c21; // 1 January 2026, written the way ZIP does
const UTF8 = 0x0800;
const VERSION = 20;
const UNIX = 3;
const mark = (a, b) => Buffer.from([0x50, 0x4b, a, b]); // 'PK' and the kind of part that follows

export function zip(files) {
  if (files.length > 0xffff) {
    throw new RangeError('ZIP32 supports at most 65,535 files.');
  }

  // Preserve the old ZIP format unless a caller requests file modes.
  const usesUnixModes = files.some((file) => file.mode !== undefined);

  const parts = [];
  const index = [];
  let at = 0;
  for (const { path, data, mode = 0o100644 } of files) {
    const name = Buffer.from(path, 'utf8');
    const packed = deflateRawSync(data, { level: 9 });
    // Both headers share these fields: version, flags, method, time, date, checksum, two sizes, two lengths.
    const about = Buffer.alloc(26);
    [VERSION, UTF8, 8, 0, DATE].forEach((value, i) => about.writeUInt16LE(value, i * 2));
    [crc32(data), packed.length, data.length].forEach((value, i) => about.writeUInt32LE(value, 10 + i * 4));
    about.writeUInt16LE(name.length, 22);
    parts.push(mark(3, 4), about, name, packed);
    // The central directory records which operating system created
    // the archive and, for Unix readers, the original file permissions.
    const creator = Buffer.alloc(2);
    creator.writeUInt16LE(
      usesUnixModes ? (UNIX << 8) | VERSION : VERSION
    );

    const rest = Buffer.alloc(14);

    if (usesUnixModes) {
      rest.writeUInt32LE(
        ((mode & 0xffff) * 0x10000) >>> 0,
        6
      );
    }

    rest.writeUInt32LE(at, 10);

    index.push(mark(1, 2), creator, about, rest, name);
    at += 4 + about.length + name.length + packed.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  mark(5, 6).copy(end);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}
