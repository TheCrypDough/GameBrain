import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { androidAbis } from './godot-android.mjs';
import { macOSAppBundlePath } from './macos-launcher.mjs';
import { exportedFiles, releaseManifestName } from './release-artifacts.mjs';
import { required, StudioError } from './studio-fields.mjs';

const nonemptyText = value => typeof value === 'string' && value.trim().length > 0;
const platformArchitectures = new Map([
  ['windows', ['x86', 'x64', 'arm64']],
  ['linux', ['x86', 'x64', 'arm32', 'arm64', 'ppc64', 'rv64', 'loongarch64']],
  ['macos', ['x64', 'arm64', 'universal']],
  ['android', androidAbis]
]);

function bootEvidence(build) {
  const { boot, application, platform, executable } = build;
  if (boot?.passed !== true || !nonemptyText(boot.marker)) return null;
  if (platform === 'android') {
    if (executable !== 'game.apk' || boot.target !== 'android-emulator' || !Number.isSafeInteger(boot.api) || boot.api < 21
        || boot.abi !== build.architecture || application?.mode !== 'debug' || !nonemptyText(application.id)
        || !nonemptyText(application.activity) || !/^[a-f0-9]{64}$/u.test(application.certificateSha256 ?? '')
        || !Array.isArray(application.abis) || !application.abis.includes(boot.abi)
        || application.abis.some(abi => !androidAbis.includes(abi))) return null;
    return { boot: { target: boot.target, api: boot.api, abi: boot.abi, marker: boot.marker, passed: true },
      application: { id: application.id, activity: application.activity, abis: application.abis,
        mode: application.mode, certificateSha256: application.certificateSha256 } };
  }
  if (boot.headless !== true || !Number.isSafeInteger(boot.frameLimit) || boot.frameLimit < 1
      || (boot.xrMode !== undefined && boot.xrMode !== 'off')
      || typeof executable !== 'string') return null;
  const macOS = build.macOS;
  if (platform === 'macos') {
    if (!macOS || !nonemptyText(macOS.appBundle) || macOS.appBundle !== macOSAppBundlePath(executable) ||
        !nonemptyText(macOS.bundleId) || !/^[a-f0-9]{64}$/u.test(macOS.templateSha256 ?? '') || macOS.signing !== 'ad-hoc') return null;
  } else if (platform === 'linux' ? executable !== 'game' : !executable.endsWith('.exe')) return null;
  return { boot: { headless: true, frameLimit: boot.frameLimit, marker: boot.marker, passed: true,
    ...(boot.xrMode && { xrMode: boot.xrMode }) }, ...(platform === 'macos' && { macOS }) };
}

export async function verifyRevisionBuild(directory, expectedManifestHash, { macArtifacts } = {}) {
  const localPath = required(directory, 'Local build folder', 2048);
  if (!isAbsolute(localPath)) throw new StudioError('Enter the absolute path to the local build folder.');

  let output;
  let build;
  let manifestText;
  try {
    output = await realpath(localPath);
    const manifest = join(output, releaseManifestName);
    const info = await lstat(manifest);
    if (!info.isFile() || info.size > 1024 * 1024) throw new Error('Invalid release manifest file');
    manifestText = await readFile(manifest);
    build = JSON.parse(manifestText.toString('utf8'));
  } catch {
    throw new StudioError(`Open a local export folder with a readable ${releaseManifestName} of up to 1 MiB.`);
  }
  if (expectedManifestHash && createHash('sha256').update(manifestText).digest('hex') !== expectedManifestHash) {
    throw new StudioError('The saved Godot build manifest changed after the mission.', 409);
  }

  const startup = build && bootEvidence(build);
  if (build?.engine !== 'godot' || !platformArchitectures.get(build.platform)?.includes(build.architecture) || (build.platform === 'macos' && !macArtifacts)
    || !nonemptyText(build.version) || !nonemptyText(build.preset) || build.smoke?.passed !== true || !nonemptyText(build.smoke.resource)
    || !startup || !Array.isArray(build.artifacts)) {
    throw new StudioError('Select a GameBrain Godot export with completed smoke and startup checks.');
  }

  const expected = new Map();
  const packedLinks = new Map(macArtifacts?.filter(file => file.symbolicLink !== undefined).map(file => [file.path, file.symbolicLink]));
  for (const artifact of build.artifacts) {
    if (!nonemptyText(artifact?.path) || expected.has(artifact.path) || !Number.isSafeInteger(artifact.bytes) || artifact.bytes < 0
      || typeof artifact.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(artifact.sha256)) {
      throw new StudioError('The release manifest contains an invalid or duplicate artifact record.');
    }
    expected.set(artifact.path, artifact);
  }
  if (!expected.get(build.executable)?.bytes) throw new StudioError('The release manifest is missing the executable artifact.');

  let artifacts;
  try {
    artifacts = await exportedFiles(output, { skipManifest: true });
  } catch {
    throw new StudioError('The export folder must contain readable regular files.');
  }
  if (artifacts.length !== expected.size || artifacts.some(file =>
    expected.get(file.path)?.sha256 !== file.sha256 || expected.get(file.path)?.bytes !== file.bytes ||
    expected.get(file.path)?.symbolicLink !== packedLinks.get(file.path))) {
    throw new StudioError('The build files differ from the release manifest. Restore the verified export or generate a new build.', 409);
  }
  return {
    engine: build.engine, version: build.version, platform: build.platform, architecture: build.architecture, preset: build.preset,
    smoke: { resource: build.smoke.resource, passed: true },
    ...startup,
    executable: build.executable, artifacts, checkedAt: new Date().toISOString()
  };
}

export function isManagedGodotDesktop(evidence) {
  return Boolean(evidence && !evidence.kind && evidence.engine === 'godot' && evidence.jobId &&
    ['windows', 'linux'].includes(evidence.platform) && evidence.boot?.headless && evidence.boot.passed &&
    evidence.architecture && evidence.artifacts?.some(file => file.path === evidence.executable && file.bytes > 0));
}

export async function verifyManagedGodotDesktop(run, evidence, directory = run.output_directory) {
  if (!isManagedGodotDesktop(evidence) || evidence.jobId !== run.id || !/^[a-f0-9]{64}$/u.test(run.manifest_hash)) {
    throw new StudioError('Choose the completed Godot export used by this revision.', 409);
  }
  const { checkedAt, ...actual } = await verifyRevisionBuild(directory, run.manifest_hash);
  const { checkedAt: reviewedAt, jobId, hostedPackage, ...reviewed } = evidence;
  if (!isDeepStrictEqual(actual, reviewed)) throw new StudioError('The Godot package no longer matches the reviewed revision.', 409);
  return actual;
}
