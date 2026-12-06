import { createHash } from 'node:crypto';
import { posix, join } from 'node:path';
import { androidAbis } from './android-emulator.mjs';
import { StudioError } from './studio-fields.mjs';
import { readChunks } from './studio-files.mjs';

const maxReceiptBytes = 16 * 1024;
export const maxAndroidReleaseBytes = 1024 ** 3;
export const androidReleaseReceiptName = 'godot-android-release.json';
export const androidBundleReceiptName = 'godot-android-bundle.json';
export const androidPackageName = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u;
export const androidSha256 = /^[a-f0-9]{64}$/u;

export function isMappedAndroidProfile(profile) {
  return ['apk', 'aab'].includes(profile?.format) && typeof profile.applicationId === 'string' &&
    androidPackageName.test(profile.applicationId) && typeof profile.certificateSha256 === 'string' &&
    androidSha256.test(profile.certificateSha256);
}

function parseReceipt(bytes, format) {
  const invalid = () => new StudioError('Choose a valid Godot Android release receipt.', 409);
  let receipt;
  try {
    receipt = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw invalid();
  }
  const isApk = format === 'apk';
  const { engine, version, preset, sourceSha256, smoke, application } = receipt ?? {};
  const artifact = receipt?.[isApk ? 'apk' : 'bundle'];
  if (engine !== 'godot' || typeof version !== 'string' || !/^4\.\d+(?:\.[\w-]+)+$/u.test(version) || version.length > 180 ||
      typeof preset !== 'string' || !preset.trim() || preset.length > 100 || /[\u0000-\u001f\u007f]/u.test(preset) ||
      typeof sourceSha256 !== 'string' || !androidSha256.test(sourceSha256) || smoke?.passed !== true ||
      typeof smoke.resource !== 'string' || !/^res:\/\/[^\\\r\n]+\.gd$/u.test(smoke.resource) || smoke.resource.length > 510 ||
      artifact?.file !== `game.${format}` || !Number.isSafeInteger(artifact.size) ||
      artifact.size < 1 || artifact.size > maxAndroidReleaseBytes ||
      typeof artifact.sha256 !== 'string' || !androidSha256.test(artifact.sha256) ||
      typeof application?.applicationId !== 'string' || !androidPackageName.test(application.applicationId) ||
      typeof application.certificateSha256 !== 'string' || !androidSha256.test(application.certificateSha256) ||
      !Number.isSafeInteger(application.minSdk) || application.minSdk < 1 ||
      !Number.isSafeInteger(application.targetSdk) || application.targetSdk < application.minSdk) throw invalid();
  if (isApk) {
    if (typeof application.versionCode !== 'string' || !/^[1-9]\d{0,9}$/u.test(application.versionCode) ||
        !Array.isArray(application.abis) || !application.abis.length ||
        application.abis.some(abi => !androidAbis.includes(abi)) || new Set(application.abis).size !== application.abis.length) {
      throw invalid();
    }
  } else if (!Number.isSafeInteger(application.versionCode) || application.versionCode < 1) throw invalid();
  return { application, artifact, evidence: { version, preset, sourceSha256, smoke: { resource: smoke.resource, passed: true },
    receiptSha256: createHash('sha256').update(bytes).digest('hex') } };
}

export function checkMappedAndroidReceipt(evidence, plan) {
  const profile = plan.godotAndroid;
  const receipt = evidence.godotAndroid;
  if (!isMappedAndroidProfile(profile) || !receipt) throw new StudioError('The worker omitted the signed Android release receipt.', 409);
  const bytes = Buffer.from(JSON.stringify(receipt, null, 2) + '\n');
  if (bytes.length > maxReceiptBytes) throw new StudioError('The worker returned an oversized Android release receipt.', 409);
  const { format, preset, applicationId, certificateSha256, script } = profile;
  const parsed = parseReceipt(bytes, format);
  const receiptName = format === 'apk' ? androidReleaseReceiptName : androidBundleReceiptName;
  const [file, report] = [parsed.artifact.file, receiptName].map(path => evidence.artifacts.find(item => item.path === path));
  if ((format === 'apk' ? receipt.bundle !== undefined : receipt.apk !== undefined) ||
      evidence.artifacts.length !== 2 || !file || !report ||
      file.sha256 !== parsed.artifact.sha256 || file.bytes !== parsed.artifact.size ||
      report.sha256 !== parsed.evidence.receiptSha256 || report.bytes !== bytes.length ||
      file.executable || report.executable || receipt.preset !== preset || receipt.version !== plan.version ||
      receipt.sourceSha256 !== plan.inputs.sha256 || receipt.smoke.resource !== 'res://' + posix.normalize(script.replaceAll('\\', '/')) ||
      parsed.application.applicationId !== applicationId || parsed.application.certificateSha256 !== certificateSha256 ||
      (format === 'aab' && !/^\d+\.\d+\.\d+$/u.test(parsed.application.bundletoolVersion ?? ''))) {
    throw new StudioError('The Android release differs from the approved build plan or verified receipt.', 409);
  }
}

export function mappedAndroidRevision(run) {
  const { godotAndroid: receipt, artifacts, networkBuild } = run.evidence;
  const isApk = Boolean(receipt.apk);
  const key = isApk ? 'apk' : 'bundle';
  const { file, size, sha256 } = receipt[key];
  const receiptName = isApk ? androidReleaseReceiptName : androidBundleReceiptName;
  const { version, preset, sourceSha256, smoke, application } = receipt;
  const { applicationId, certificateSha256, versionCode, minSdk, targetSdk } = application;
  return { kind: isApk ? 'android-apk' : 'android-bundle', platform: 'android',
    ...(isApk ? { hostedPackage: true, abis: application.abis } : { bundletoolVersion: application.bundletoolVersion }),
    applicationId, certificateSha256, versionCode, minSdk, targetSdk, [key]: { id: run.id, size, sha256 },
    godotRelease: { version, preset, sourceSha256, smoke, receiptSha256: artifacts.find(item => item.path === receiptName).sha256 },
    networkBuild: { worker: networkBuild.worker, file } };
}

export function mappedAndroidPackagePath(directory, evidence, format) {
  const id = evidence[format === 'apk' ? 'apk' : 'bundle'].id;
  if (!directory || evidence.networkBuild.file !== 'game.' + format || !androidSha256.test(id)) {
    throw new StudioError('The managed Android worker package is unavailable on this host.', 404);
  }
  return join(directory, id, 'build', evidence.networkBuild.file);
}

export async function readGodotAndroidReceipt(openImport, path, format) {
  const { handle, info } = await openImport(path, '.json', 'Godot release receipt');
  try {
    if (info.size < 1 || info.size > maxReceiptBytes) throw new StudioError('Use a Godot release receipt up to 16 KiB.', 413);
    const chunks = [];
    for await (const chunk of readChunks(handle, 0, info.size - 1)) chunks.push(chunk);
    const current = await handle.stat();
    if (current.size !== info.size || current.mtimeMs !== info.mtimeMs || current.ctimeMs !== info.ctimeMs) {
      throw new StudioError('The Godot release receipt changed during import.', 409);
    }
    return parseReceipt(Buffer.concat(chunks), format);
  } finally {
    await handle.close();
  }
}
