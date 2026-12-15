import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';

export function zipEntries(archive, { includeModes = false } = {}) {
  const end = archive.lastIndexOf(Buffer.from('504b0506', 'hex'));
  assert.ok(end >= 0, 'The ZIP needs a complete central directory.');
  const count = archive.readUInt16LE(end + 10);
  let start = archive.readUInt32LE(end + 16);
  const entries = new Map();
  for (let index = 0; index < count; index++) {
    assert.equal(archive.readUInt32LE(start), 0x02014b50);
    const method = archive.readUInt16LE(start + 10);
    const size = archive.readUInt32LE(start + 20);
    const nameLength = archive.readUInt16LE(start + 28);
    const local = archive.readUInt32LE(start + 42);
    assert.equal(archive.readUInt32LE(local), 0x04034b50);
    const offset = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const contents = archive.subarray(offset, offset + size);
    const bytes = method === 8 ? inflateRawSync(contents) : contents;
    const name = archive.toString('utf8', start + 46, start + 46 + nameLength);
    entries.set(name, includeModes ? { bytes, mode: archive.readUInt32LE(start + 38) >>> 16 } : bytes);
    start += 46 + nameLength + archive.readUInt16LE(start + 30) + archive.readUInt16LE(start + 32);
  }
  return entries;
}
