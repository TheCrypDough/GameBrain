import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { fileParts, verifyPortableResult } from './portable-engine.mjs';
import { createPrivateStreamer } from './private-media.mjs';
import { releaseManifestName, releaseManifestText } from './release-artifacts.mjs';
import { isManagedGodotDesktop, verifyManagedGodotDesktop } from './revision-build-evidence.mjs';
import { StudioError } from './studio-fields.mjs';
import { assertPortablePaths, packageZipMode } from './studio-files.mjs';

const streamFile = createPrivateStreamer();
const zipTimestamp = new Date('2000-01-01T00:00:00.000Z');

export const revisionPackageArchitecture = evidence =>
  evidence.desktopLauncher?.architecture ?? evidence.unityDesktop?.architecture ?? evidence.iosSimulator?.architecture ??
  evidence.iosArchive?.architecture ?? evidence.architecture;

export const isPrivateIOSPackage = evidence => Boolean(evidence?.iosSimulator || evidence?.iosArchive);

export function hasRevisionPackage(evidence) {
  return isManagedGodotDesktop(evidence) ||
    Boolean(evidence?.kind === 'portable-engine' && evidence.jobId && evidence.artifacts?.length);
}

export async function verifyRevisionPackage(store, projectId, evidence) {
  if (!hasRevisionPackage(evidence)) throw new StudioError('This revision has no managed package.', 404);
  if (evidence.kind === 'portable-engine') {
    const run = store.portableEngines.get(projectId, evidence.jobId);
    await verifyPortableResult(run, evidence);
    const { engine, version, platform, artifacts } = evidence;
    const architecture = revisionPackageArchitecture(evidence);
    const { iosSimulator, iosArchive } = evidence;
    return { run, manifest: { engine, version, platform, ...(architecture && { architecture }),
      ...(iosSimulator && { target: 'ios-simulator', iosSimulator }),
      ...(iosArchive && { target: 'ios-device-archive', iosArchive }), artifacts }, files: artifacts };
  }
  const run = store.godotJobs.build(projectId, evidence.jobId);
  const manifest = await verifyManagedGodotDesktop(run, evidence);
  for (const { path } of manifest.artifacts) fileParts(path);
  const files = manifest.artifacts.map(file => ({ ...file, executable: manifest.platform === 'linux' && file.path === manifest.executable }));
  const receipt = await lstat(join(run.output_directory, releaseManifestName)).catch(() => null);
  if (!receipt?.isFile() || receipt.size > 1024 * 1024) throw new StudioError('The saved Godot build manifest is unavailable.', 409);
  files.push({ path: releaseManifestName, bytes: receipt.size, sha256: run.manifest_hash });
  assertPortablePaths(files);
  return { run, manifest, files };
}

export async function downloadRevisionPackage(response, store, projectId, evidence) {
  const { run, manifest, files } = await verifyRevisionPackage(store, projectId, evidence);
  const archive = new ZipFile();
  const active = new Set();
  archive.on('error', error => archive.outputStream.destroy(error));
  archive.addBuffer(Buffer.from(releaseManifestText(manifest)), 'build-evidence.json', { mtime: zipTimestamp });
  for (const file of files) {
    archive.addReadStreamLazy('build/' + file.path, { size: file.bytes, compress: false,
      mtime: zipTimestamp, mode: packageZipMode(file) }, callback => {
      const input = { path: join(run.output_directory, ...fileParts(file.path)), size: file.bytes, digest: file.sha256 };
      const stream = Readable.from(streamFile.verifiedChunks(input), { objectMode: false });
      active.add(stream);
      stream.once('error', error => archive.outputStream.destroy(error));
      stream.once('close', () => active.delete(stream));
      callback(null, stream);
    });
  }
  response.setHeader('Content-Type', 'application/zip');
  response.setHeader('Content-Disposition', 'attachment; filename="gamebrain-package-' + run.id.slice(0, 12) + '.zip"');
  const streamed = pipeline(archive.outputStream, response);
  try {
    archive.end();
    await streamed;
  } finally {
    for (const stream of active) stream.destroy();
  }
}
