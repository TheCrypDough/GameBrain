import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import { ZipFile } from 'yazl';
import { inspectDesktopLauncher } from './godot-release.mjs';
import { macOSAppBundlePath } from './macos-launcher.mjs';
import { verifyPortableResult } from './portable-engine.mjs';
import { createPrivateStreamer } from './private-media.mjs';
import { verifyRevisionBuild } from './revision-build-evidence.mjs';
import { StudioError } from './studio-fields.mjs';
import { assertPortablePaths, packageZipMode } from './studio-files.mjs';

export const steamDepotTargets = Object.freeze({
  windows: { platform: 'windows', name: 'Windows' },
  linux: { platform: 'linux', name: 'Linux' },
  linuxArm64: { platform: 'linux', name: 'Linux ARM64', architecture: 'arm64', folderName: 'linux-arm64' },
  macos: { platform: 'macos', name: 'macOS' },
  android: { platform: 'android', name: 'Android' }
});
const streamFile = createPrivateStreamer();

export const steamRevisionArchitecture = evidence => evidence.desktopLauncher?.architecture ?? evidence.unityDesktop?.architecture ?? evidence.architecture;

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
  for (const [target, details] of Object.entries(steamDepotTargets)) {
    const { name } = details;
    const revisionId = body[`${target}Revision`]?.trim();
    const folder = body[`${target}Folder`]?.trim();
    const id = body[`${target}Depot`]?.trim();
    if (!revisionId && !folder && !id) continue;
    if (!revisionId) throw new StudioError(`Select an accepted ${name} revision.`);
    const depotId = steamId(id, `${name} depot ID`);
    if (used.has(depotId)) throw new StudioError('Use a distinct Steamworks ID for the app and each depot.');
    used.add(depotId);
    depots.push({ ...details, revisionId, depotId, folder });
  }
  if (!depots.length) throw new StudioError('Select at least one accepted build revision.');
  return { appId, depots };
}

function reviewedEvidence({ checkedAt, jobId, hostedPackage, ...evidence }) {
  return evidence;
}

export async function prepareSteamDepot(selection, revision, job, androidApks) {
  const { platform, depotId, folder, name, architecture: selectedArchitecture, folderName = platform } = selection;
  const content = 'content/' + folderName;
  if (revision.platform !== platform) throw new StudioError('Select an accepted revision for this depot’s operating system.', 409);
  const evidence = revision.evidence;
  if (platform === 'android') {
    if (!androidApks || evidence.kind !== 'android-apk' || folder) {
      throw new StudioError('Use an accepted signed release APK from this Studio to prepare the Android depot.', 409);
    }
    const files = (await androidApks.steamFiles(evidence)).map(file => ({ ...file, mode: packageZipMode(file) }));
    const { applicationId, versionCode, certificateSha256, minSdk, targetSdk, abis } = evidence;
    return { id: depotId, platform, content, revision: { id: revision.id, label: revision.label }, executable: files[0].path,
      android: { applicationId, versionCode, certificateSha256, minSdk, targetSdk, abis }, files };
  }
  if (evidence.jobId && (!job || folder)) throw new StudioError('Use the original mission export for this revision.', 409);
  const path = job?.output_directory ?? folder;
  if (!path || path.length > 2048 || !isAbsolute(path)) {
    throw new StudioError(`Enter the original absolute build folder for the ${name} revision.`);
  }
  const directory = await realpath(path).catch(() => { throw new StudioError('The original build folder is unavailable.', 409); });
  let executable = evidence.executable;
  const expectedArchitecture = steamRevisionArchitecture(evidence);
  if (selectedArchitecture && selectedArchitecture !== expectedArchitecture) {
    throw new StudioError(`Select an accepted ${name} revision with the matching architecture.`, 409);
  }
  if (evidence.kind === 'portable-engine') {
    if (!job) throw new StudioError('Use the original mission export for this revision.', 409);
    await verifyPortableResult(job, evidence);
    executable = evidence.desktopLauncher?.path ?? evidence.unityDesktop?.launcher;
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
  const appBundle = platform === 'macos' && evidence.desktopLauncher?.appBundle;
  if (appBundle && (appBundle !== macOSAppBundlePath(executable) ||
      !evidence.artifacts.some(file => file.path === appBundle + '/Contents/Info.plist' && file.bytes && file.symbolicLink === undefined))) {
    throw new StudioError('The macOS launch bundle differs from the reviewed launcher.', 409);
  }
  const files = [];
  for (const file of evidence.artifacts) {
    const source = join(directory, ...file.path.split('/'));
    const info = await lstat(source).catch(() => null);
    if (!info?.isFile()) throw new StudioError('An accepted build file is unavailable.', 409);
    const canExecute = file.path === executable || (file.executable ?? ((info.mode & 0o111) !== 0));
    const mode = packageZipMode(file, platform !== 'windows' && canExecute);
    files.push({ ...file, source, mode });
  }
  return { id: depotId, platform, architecture, content, engine: evidence.engine, engineVersion: evidence.version,
    revision: { id: revision.id, label: revision.label }, executable, ...(appBundle && { launchOption: appBundle }), files };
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

function depotScript({ id, content }) {
  return `"DepotBuild"
{
  "DepotID" "${id}"
  "ContentRoot" "../${content}"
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
  if (new Set(depots.map(({ platform, architecture }) => `${platform}/${architecture ?? ''}`)).size !== depots.length) {
    throw new StudioError('Select one depot for each operating system and architecture.', 409);
  }
  const archive = new ZipFile();
  const active = new Set();
  archive.on('error', error => archive.outputStream.destroy(error));
  const script = `scripts/app_build_${appId}.vdf`;
  const manifest = { appId, preview: true, appScript: script, depots: depots.map(({ files, ...depot }) => ({
    ...depot, script: `scripts/depot_build_${depot.id}.vdf`,
    files: files.map(({ path, bytes, sha256, symbolicLink }) => ({ path, bytes, sha256, ...(symbolicLink !== undefined && { symbolicLink }) }))
  })) };
  archive.addBuffer(Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`), 'steam-kit.json');
  archive.addBuffer(Buffer.from(appScript(appId, depots)), script);
  archive.addEmptyDirectory('output/');
  for (const depot of depots) {
    archive.addBuffer(Buffer.from(depotScript(depot)), `scripts/depot_build_${depot.id}.vdf`);
    for (const file of depot.files) {
      const entry = `${depot.content}/${file.path}`;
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
