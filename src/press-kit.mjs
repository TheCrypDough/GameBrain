import { StudioError } from './studio-fields.mjs';
import { streamLibraryZip } from './library-zip.mjs';

function entryName(version, position) {
  const filename = version.filename.replace(/[^a-zA-Z0-9_.-]+/gu, '-').replace(/\.+$/u, '').slice(-100) || 'asset';
  return `media/${String(position + 1).padStart(3, '0')}-${filename}`;
}

export async function downloadPressKit(response, entry, summary, copyText, versions, libraryFiles, { prelaunch = false, placementId, teaserKitId, recheck } = {}) {
  if (versions.length && !libraryFiles) throw new StudioError('Press assets are unavailable on this host.', 409);
  for (const version of versions) await libraryFiles.verify(version);

  const files = versions.map((version, index) => ({
    path: entryName(version, index), title: version.title, version: version.label, kind: version.kind,
    bytes: version.size, sha256: version.sha256, credit: version.credit, rights: version.rights,
    ...(version.source && { source: version.source })
  }));
  const prefix = prelaunch ? 'gamebrain-prelaunch-press' : 'gamebrain-press';
  const filename = teaserKitId ? `gamebrain-teaser-${teaserKitId}.zip` : placementId ? `gamebrain-placement-${placementId}.zip` : `${prefix}-${entry.id}.zip`;
  const documents = { 'press-kit.json': JSON.stringify({ ...summary, media: files }, null, 2) + '\n' };
  if (summary.copy.length) documents['release-copy.txt'] = copyText;
  return streamLibraryZip(response, libraryFiles, { filename, documents, timestamp:entry.created_at,
    files:versions.map((version,index)=>({version,path:files[index].path})), recheck });
}
