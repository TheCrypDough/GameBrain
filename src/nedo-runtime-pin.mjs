import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import { maxNedoRuntimeBytes } from './nedo-runtime.mjs';
import { StudioError } from './studio-fields.mjs';
import { readChunks } from './studio-files.mjs';

class SnapshotReader extends yauzl.RandomAccessReader {
  constructor(handle) {
    super();
    this.handle = handle;
  }

  _readStreamForRange(start, end) {
    return Readable.from(readChunks(this.handle, start, end - 1), { objectMode: false });
  }
}

export function withNedoKit(libraryFiles, kit, use) {
  return libraryFiles.withVerifiedVersion(kit, async (handle, info) => {
    const archive = await yauzl.fromRandomAccessReaderPromise(new SnapshotReader(handle), info.size,
      { strictFileNames: true, autoClose: false });
    try {
      if (archive.entryCount > 256) throw new Error('Unexpected deformation kit contents.');
      return await use(archive);
    } finally { archive.close(); }
  });
}

export async function pinNedoAnimation({ library, libraryFiles, projectId, sceneVersion, scratchRoot = tmpdir() }) {
  const source = library.nedoRuntimeSource(projectId, sceneVersion);
  const save = snapshot => library.pinNedoRuntime(projectId, sceneVersion, source, snapshot);
  if (source.existing) {
    await libraryFiles.verify(source.existing);
    return save();
  }

  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(scratchRoot, 'nedo-animation-'));
  const file = { path: join(scratch, source.runtime.file), filename: source.runtime.file };
  try {
    try {
      await withNedoKit(libraryFiles, source.kit, async archive => {
        let animation;
        for await (const entry of archive.eachEntry()) {
          if (entry.fileName.toLowerCase() !== file.filename) continue;
          if (animation || entry.fileName !== file.filename || entry.uncompressedSize < 1 ||
              entry.uncompressedSize > maxNedoRuntimeBytes) throw new Error('Unexpected deformation animation entry.');
          animation = entry;
        }
        if (!animation) throw new Error('The deformation animation entry is missing.');
        await pipeline(await archive.openReadStreamPromise(animation), createWriteStream(file.path, { flags: 'wx', mode: 0o600 }));
      });
    } catch {
      throw new StudioError('The deformation kit does not contain one readable animated glTF.', 409);
    }
    return await libraryFiles.retainFilePair(file, null, save);
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  }
}
