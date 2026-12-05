import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import { ZipFile } from 'yazl';
import { inspectDesktopLauncher } from './godot-release.mjs';
import { verifyPortableResult } from './portable-engine.mjs';
import { createPrivateStreamer } from './private-media.mjs';
import { verifyRevisionBuild } from './revision-build-evidence.mjs';
import { StudioError } from './studio-fields.mjs';

export const steamPlatforms = Object.freeze({ windows: 'Windows', linux: 'Linux' });
const streamFile = createPrivateStreamer();

export function steamId(value, label) {
  if (!/^[1-9]\d{0,9}$/u.test(value ?? '') || Number(value) > 0xffffffff) {
    throw new StudioError(`Enter a valid ${label} from Steamworks.`);
  }
  return value;
}

export function steamKitInput(body) {
  const appId = steamId(body.appId, 'app ID');
  const depots = [];
  const used = new Set([appId]);
  for (const [platform, name] of Object.entries(steamPlatforms)) {
    const revisionId = body[`${platform}Revision`]?.trim();
    const folder = body[`${platform}Folder`]?.trim();
    const id = body[`${platform}Depot`]?.trim();
    if (!revisionId && !folder && !id) continue;
    if (!revisionId) throw new StudioError(`Select an accepted ${name} revision.`);
    const depotId = steamId(id, `${name} depot ID`);
    if (used.has(depotId)) throw new StudioError('Use a distinct Steamworks ID for the app and each depot.');
    used.add(depotId);
    depots.push({ platform, revisionId, depotId, folder });
  }
  if (!depots.length) throw new StudioError('Select at least one accepted desktop revision.');
  return { appId, depots };
}

function reviewedEvidence({ checkedAt, jobId, ...evidence }) {
  return evidence;
}

export function assertPortablePaths(files) {
  const seen = new Map();
  for (const { path } of files) {
    const parts = path.split('/');
    for (let length = 1; length <= parts.length; length++) {
      const part = parts[length - 1];
      if (!part || /[\x00-\x1f\x7f\\:<>"|?*]|[. ]$/u.test(part)
          || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/iu.test(part)) {
        throw new StudioError('The build contains a filename that cannot be extracted on Windows.', 409);
      }
      const name = parts.slice(0, length).join('/');
      const key = name.normalize('NFC').toLowerCase();
      const entry = { name, file: length === parts.length };
      if (seen.has(key) && !isDeepStrictEqual(seen.get(key), entry)) {
        throw new StudioError('The build contains conflicting portable paths.', 409);
      }
      seen.set(key, entry);
    }
  }
}

export async function prepareSteamDepot(selection, revision, job) {
  const { platform, depotId, folder } = selection;
  if (revision.platform !== platform) throw new StudioError('Select an accepted revision for this depot’s operating system.', 409);
  if (revision.evidence.jobId && (!job || folder)) throw new StudioError('Use the original mission export for this revision.', 409);
  const path = job?.output_directory ?? folder;
  if (!path || path.length > 2048 || !isAbsolute(path)) {
    throw new StudioError(`Enter the original absolute build folder for the ${steamPlatforms[platform]} revision.`);
  }
  const directory = await realpath(path).catch(() => { throw new StudioError('The original build folder is unavailable.', 409); });
  const evidence = revision.evidence;
  let executable = evidence.executable;
  let expectedArchitecture = evidence.architecture;
  if (evidence.kind === 'portable-engine') {
    if (!job) throw new StudioError('Use the original mission export for this revision.', 409);
    await verifyPortableResult(job, evidence);
    executable = evidence.desktopLauncher?.path ?? evidence.unityDesktop?.launcher;
    expectedArchitecture = evidence.desktopLauncher?.architecture ?? evidence.unityDesktop?.architecture;
  } else {
    const verified = await verifyRevisionBuild(directory, job?.manifest_hash);
    if (!isDeepStrictEqual(reviewedEvidence(verified), reviewedEvidence(evidence))) {
      throw new StudioError('The export differs from the accepted revision. Restore the original folder or accept a new revision.', 409);
    }
  }
  assertPortablePaths(evidence.artifacts);
  if (!expectedArchitecture || !evidence.artifacts.some(file => file.path === executable)) {
    throw new StudioError('Select a desktop revision with a verified launcher.', 409);
  }
  const binary = evidence.desktopLauncher?.binary ?? executable;
  if (!evidence.artifacts.some(file => file.path === binary)) throw new StudioError('The launcher binary is missing from the accepted package.', 409);
  const architecture = await inspectDesktopLauncher(platform, join(directory, ...binary.split('/'))).catch(() => null);
  if (architecture !== expectedArchitecture) throw new StudioError('The launcher does not match the accepted architecture.', 409);
  const files = [];
  for (const file of evidence.artifacts) {
    const source = join(directory, ...file.path.split('/'));
    const info = await lstat(source).catch(() => null);
    if (!info?.isFile()) throw new StudioError('An accepted build file is unavailable.', 409);
    const canExecute = file.path === executable || (file.executable ?? ((info.mode & 0o111) !== 0));
    const mode = platform === 'linux' && canExecute ? 0o100755 : 0o100644;
    files.push({ ...file, source, mode });
  }
  return { id: depotId, platform, architecture, engine: evidence.engine, engineVersion: evidence.version,
    revision: { id: revision.id, label: revision.label }, executable, files };
}

function appScript(appId, depots) {
  return `"AppBuild"
{
  "AppID" "${appId}"
  "Desc" "GameBrain reviewed build preview"
  "ContentRoot" "../content"
  "BuildOutput" "../output"
  "Preview" "1"
  "Depots"
  {
${depots.map(({ id }) => `    "${id}" "depot_build_${id}.vdf"`).join('\n')}
  }
}
`;
}

function depotScript({ id, platform }) {
  return `"DepotBuild"
{
  "DepotID" "${id}"
  "ContentRoot" "../content/${platform}"
  "FileMapping"
  {
    "LocalPath" "*"
    "DepotPath" "."
    "recursive" "1"
  }
}
`;
}

export async function downloadSteamKit(response, appId, depots) {
  const archive = new ZipFile();
  const active = new Set();
  archive.on('error', error => archive.outputStream.destroy(error));
  const script = `scripts/app_build_${appId}.vdf`;
  const manifest = { appId, preview: true, appScript: script, depots: depots.map(({ files, ...depot }) => ({
    ...depot, content: `content/${depot.platform}`, script: `scripts/depot_build_${depot.id}.vdf`,
    files: files.map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 }))
  })) };
  archive.addBuffer(Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`), 'steam-kit.json');
  archive.addBuffer(Buffer.from(appScript(appId, depots)), script);
  archive.addEmptyDirectory('output/');
  for (const depot of depots) {
    archive.addBuffer(Buffer.from(depotScript(depot)), `scripts/depot_build_${depot.id}.vdf`);
    for (const file of depot.files) {
      const entry = `content/${depot.platform}/${file.path}`;
      archive.addReadStreamLazy(entry, { size: file.bytes, compress: false, mode: file.mode }, callback => {
        const input = { path: file.source, size: file.bytes, digest: file.sha256 };
        const stream = Readable.from(streamFile.verifiedChunks(input), { objectMode: false });
        active.add(stream);
        stream.once('error', error => archive.outputStream.destroy(error));
        stream.once('close', () => active.delete(stream));
        callback(null, stream);
      });
    }
  }
  response.setHeader('Content-Type', 'application/zip');
  response.setHeader('Content-Disposition', `attachment; filename="gamebrain-steampipe-${appId}.zip"`);
  const output = pipeline(archive.outputStream, response);
  try {
    archive.end();
    await output;
  } finally {
    for (const stream of active) stream.destroy();
  }
}
