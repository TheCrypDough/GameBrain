import { open } from 'node:fs/promises';

const architectures = new Map([[0x01000007, 'x64'], [0x0100000c, 'arm64']]);
const machHeaderSize = 32;
const machExecute = 2;

export const macOSAppBundlePath = launcher => /^(.+\.app)\/Contents\/MacOS\/[^/]+$/u.exec(launcher)?.[1];

async function readHeader(binary, bytes, offset) {
  const buffer = Buffer.alloc(bytes);
  if ((await binary.read(buffer, 0, bytes, offset)).bytesRead !== bytes) throw new Error('The Mach-O header is truncated.');
  return buffer;
}

async function executableSlice(binary, offset, size, platform) {
  if (size < machHeaderSize) throw new Error('The Mach-O executable slice is truncated.');
  const header = await readHeader(binary, machHeaderSize, offset);
  const arch = architectures.get(header.readUInt32LE(4));
  if (header.readUInt32LE(0) !== 0xfeedfacf || !arch || header.readUInt32LE(12) !== machExecute) {
    throw new Error('The macOS launcher must be a 64-bit Mach-O executable for Intel or Apple silicon.');
  }
  const commands = header.readUInt32LE(16);
  const commandBytes = header.readUInt32LE(20);
  if (!commands || commandBytes < commands * 8 || commandBytes > size - machHeaderSize) {
    throw new Error('The Mach-O load command table is invalid.');
  }
  if (platform !== undefined) {
    const target = platform === 7 ? 'the iOS Simulator' : 'an iOS device';
    if (commandBytes > 1024 * 1024) throw new Error('The Mach-O load command table is too large.');
    const table = await readHeader(binary, commandBytes, offset + machHeaderSize);
    let cursor = 0;
    let found = false;
    for (let index = 0; index < commands; index++) {
      if (cursor + 8 > table.length) throw new Error('The Mach-O load command is truncated.');
      const length = table.readUInt32LE(cursor + 4);
      if (length < 8 || length % 8 || cursor + length > table.length) throw new Error('The Mach-O load command is invalid.');
      if (table.readUInt32LE(cursor) === 0x32) {
        if (found || length < 24 || table.readUInt32LE(cursor + 8) !== platform) {
          throw new Error(`The executable does not target ${target}.`);
        }
        found = true;
      }
      cursor += length;
    }
    if (!found || cursor !== table.length) throw new Error(`The executable is missing a valid build platform for ${target}.`);
  }
  return arch;
}

async function inspectExecutable(executable, platform) {
  const binary = await open(executable, 'r');
  try {
    const { size } = await binary.stat();
    const header = await readHeader(binary, 8, 0);
    const magic = header.readUInt32BE(0);
    if (magic !== 0xcafebabe && magic !== 0xcafebabf) return await executableSlice(binary, 0, size, platform);

    // The universal header is big-endian. Each embedded Mach-O has its own header.
    const wide = magic === 0xcafebabf;
    const recordBytes = wide ? 32 : 20;
    const count = header.readUInt32BE(4);
    if (!count || count > architectures.size) throw new Error('The universal launcher has unsupported architecture records.');
    const records = await readHeader(binary, count * recordBytes, 8);
    const slices = [];
    for (let record = 0; record < records.length; record += recordBytes) {
      const expected = architectures.get(records.readUInt32BE(record));
      const offset = wide ? records.readBigUInt64BE(record + 8) : BigInt(records.readUInt32BE(record + 8));
      const length = wide ? records.readBigUInt64BE(record + 16) : BigInt(records.readUInt32BE(record + 12));
      if (!expected || offset < BigInt(8 + records.length) || length < BigInt(machHeaderSize) || offset + length > BigInt(size) ||
          slices.some(slice => slice.arch === expected || (offset < slice.end && offset + length > slice.offset))) {
        throw new Error('The universal launcher has an invalid Mach-O slice.');
      }
      const arch = await executableSlice(binary, Number(offset), Number(length), platform);
      if (arch !== expected) throw new Error('The universal and embedded architecture records differ.');
      slices.push({ arch, offset, end: offset + length });
    }
    return slices.length === 2 ? 'universal' : slices[0].arch;
  } finally {
    await binary.close();
  }
}

export const inspectMacOSLauncher = executable => inspectExecutable(executable);
export const inspectIOSSimulatorLauncher = executable => inspectExecutable(executable, 7);
export const inspectIOSDeviceLauncher = executable => inspectExecutable(executable, 2);
