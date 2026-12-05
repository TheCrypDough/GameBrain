import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { exportedFiles, releaseManifestName } from './release-artifacts.mjs';
import { required, StudioError } from './studio-fields.mjs';

const nonemptyText = value => typeof value === 'string' && value.trim().length > 0;
const platformArchitectures = new Map([
  ['windows', ['x86', 'x64', 'arm64']],
  ['linux', ['x86', 'x64', 'arm32', 'arm64', 'ppc64', 'rv64', 'loongarch64']]
]);

export async function verifyRevisionBuild(directory) {
  const localPath = required(directory, 'Local build folder', 2048);
  if (!isAbsolute(localPath)) throw new StudioError('Enter the absolute path to the local build folder.');

  let output;
  let build;
  try {
    output = await realpath(localPath);
    const manifest = join(output, releaseManifestName);
    const info = await lstat(manifest);
    if (!info.isFile() || info.size > 1024 * 1024) throw new Error('Invalid release manifest file');
    build = JSON.parse(await readFile(manifest, 'utf8'));
  } catch {
    throw new StudioError(`Open a local export folder with a readable ${releaseManifestName} of up to 1 MiB.`);
  }

  const launcher = typeof build?.executable === 'string' && (build.platform === 'linux' ? build.executable === 'game' : build.executable.endsWith('.exe'));
  if (build?.engine !== 'godot' || !platformArchitectures.get(build.platform)?.includes(build.architecture)
    || !nonemptyText(build.version) || !nonemptyText(build.preset) || build.smoke?.passed !== true || !nonemptyText(build.smoke.resource)
    || build.boot?.passed !== true || build.boot.headless !== true || !nonemptyText(build.boot.marker)
    || !Number.isSafeInteger(build.boot.frameLimit) || build.boot.frameLimit < 1
    || !launcher || !Array.isArray(build.artifacts)) {
    throw new StudioError('Select a GameBrain Godot desktop export with completed smoke and startup checks.');
  }

  const expected = new Map();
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
    expected.get(file.path)?.sha256 !== file.sha256 || expected.get(file.path)?.bytes !== file.bytes)) {
    throw new StudioError('The build files differ from the release manifest. Restore the verified export or generate a new build.', 409);
  }
  return {
    engine: build.engine, version: build.version, platform: build.platform, architecture: build.architecture, preset: build.preset,
    smoke: { resource: build.smoke.resource, passed: true },
    boot: { headless: true, frameLimit: build.boot.frameLimit, marker: build.boot.marker, passed: true },
    executable: build.executable, artifacts, checkedAt: new Date().toISOString()
  };
}
