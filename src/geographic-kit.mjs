import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';

export async function packageGeographicKit(path, files, receiptName, receipt) {
  const archive = new ZipFile();
  archive.on('error', error => archive.outputStream.destroy(error));
  for (const [filename, filePath] of Object.entries(files)) archive.addFile(filePath, filename);
  archive.addBuffer(Buffer.from(JSON.stringify(receipt, null, 2) + '\n'), receiptName);
  archive.end();
  await pipeline(archive.outputStream, createWriteStream(path, { flags: 'wx', mode: 0o600 }));
}
