import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { StudioError } from './studio-fields.mjs';

function entryName(version, position) {
  const filename = version.filename.replace(/[^a-zA-Z0-9_.-]+/gu, '-').replace(/\.+$/u, '').slice(-100) || 'asset';
  return `media/${String(position + 1).padStart(3, '0')}-${filename}`;
}

export async function downloadPressKit(response, entry, summary, copyText, versions, libraryFiles, { prelaunch = false, placementId, teaserKitId, recheck } = {}) {
  if (versions.length && !libraryFiles) throw new StudioError('Press assets are unavailable on this host.', 409);
  const { ZipFile } = await import('yazl').catch(() => {
    throw new StudioError('Install the GameBrain checkout dependencies to export a press kit.', 409);
  });
  for (const version of versions) await libraryFiles.verify(version);

  recheck?.();
  const files = versions.map((version, index) => ({
    path: entryName(version, index), title: version.title, version: version.label, kind: version.kind,
    bytes: version.size, sha256: version.sha256, credit: version.credit, rights: version.rights,
    ...(version.source && { source: version.source })
  }));
  const archive = new ZipFile();
  archive.on('error', error => archive.outputStream.destroy(error));
  const active = new Set();
  const mtime = new Date(entry.created_at);
  archive.addBuffer(Buffer.from(JSON.stringify({ ...summary, media: files }, null, 2) + '\n'), 'press-kit.json', { mtime });
  if (summary.copy.length) archive.addBuffer(Buffer.from(copyText), 'release-copy.txt', { mtime });
  for (const [index, version] of versions.entries()) {
    archive.addReadStreamLazy(files[index].path, { mtime, size: version.size, compress: false }, callback => {
      const stream = Readable.from(libraryFiles.archiveChunks(version), { objectMode: false });
      active.add(stream);
      stream.once('error', error => archive.outputStream.destroy(error));
      stream.once('close', () => active.delete(stream));
      callback(null, stream);
    });
  }
  response.setHeader('Content-Type', 'application/zip');
  const prefix = prelaunch ? 'gamebrain-prelaunch-press' : 'gamebrain-press';
  const filename = teaserKitId ? `gamebrain-teaser-${teaserKitId}.zip` : placementId ? `gamebrain-placement-${placementId}.zip` : `${prefix}-${entry.id}.zip`;
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  const output = pipeline(archive.outputStream, response);
  try {
    archive.end();
    await output;
  } finally {
    for (const stream of active) stream.destroy();
  }
}
