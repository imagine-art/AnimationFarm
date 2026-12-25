import assert from 'node:assert/strict';
import test from 'node:test';

import { zip } from '../factory/publish/zip.js';

// Read the ZIP central directory to verify creator OS and file mode.
function entriesOf(archive) {
  const signature = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  let end = -1;

  const minimum = Math.max(0, archive.length - 0xffff - 22);

  for (let i = archive.length - 22; i >= minimum; i--) {
    if (archive.subarray(i, i + 4).equals(signature)) {
      end = i;
      break;
    }
  }

  assert.notEqual(end, -1, 'ZIP end record must exist');

  const count = archive.readUInt16LE(end + 10);
  let offset = archive.readUInt32LE(end + 16);

  const entries = [];

  for (let i = 0; i < count; i++) {
    assert.equal(
      archive.readUInt32LE(offset),
      0x02014b50,
      'central directory entry must exist'
    );

    const creator = archive.readUInt16LE(offset + 4);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);

    const name = archive.subarray(
      offset + 46,
      offset + 46 + nameLength
    ).toString('utf8');

    const externalAttributes = archive.readUInt32LE(offset + 38);

    entries.push({
      name,
      creatorOS: creator >>> 8,
      mode: externalAttributes >>> 16,
    });

    offset += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

test('ZIP without explicit modes retains the legacy creator metadata', () => {
  const files = [{
    path: 'hello.txt',
    data: Buffer.from('hello'),
  }];

  const first = zip(files);
  const second = zip(files);

  assert.deepEqual(first, second);

  const [entry] = entriesOf(first);

  assert.equal(entry.name, 'hello.txt');
  assert.equal(entry.creatorOS, 0);
  assert.equal(entry.mode, 0);
});

test('ZIP records UNIX executable permissions when modes are supplied', () => {
  const archive = zip([
    {
      path: 'Start Linux.sh',
      data: Buffer.from('#!/bin/sh\n'),
      mode: 0o100755,
    },
    {
      path: 'README.txt',
      data: Buffer.from('AnimationFarm'),
      mode: 0o100644,
    },
  ]);

  const entries = entriesOf(archive);

  assert.equal(entries.length, 2);

  assert.deepEqual(entries, [
    {
      name: 'Start Linux.sh',
      creatorOS: 3,
      mode: 0o100755,
    },
    {
      name: 'README.txt',
      creatorOS: 3,
      mode: 0o100644,
    },
  ]);
});
