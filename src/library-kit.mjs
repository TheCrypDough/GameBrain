import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';

// Small, already verified project files. Keep transient paths and timestamps out.
export async function writeProjectZip(response, files) {
  const archive = new ZipFile();
  archive.on('error', error => archive.outputStream.destroy(error));
  const mtime = new Date('2000-01-01T00:00:00Z');
  for (const [path, bytes] of Object.entries(files)) archive.addBuffer(bytes, path, { mtime, forceDosTimestamp: true });
  archive.end();
  await pipeline(archive.outputStream, response);
}

export async function packageLibraryKit(path, files, receiptName, receipt) {
  const archive = new ZipFile();
  archive.on('error', error => archive.outputStream.destroy(error));
  for (const [filename, source] of Object.entries(files)) {
    if (Buffer.isBuffer(source)) archive.addBuffer(source, filename);
    else archive.addFile(source, filename);
  }
  archive.addBuffer(Buffer.from(JSON.stringify(receipt, null, 2) + '\n'), receiptName);
  archive.end();
  await pipeline(archive.outputStream, createWriteStream(path, { flags: 'wx', mode: 0o600 }));
}
