import { createHash } from 'node:crypto';
import { androidAbis } from './android-emulator.mjs';
import { StudioError } from './studio-fields.mjs';
import { readChunks } from './studio-files.mjs';

const maxReceiptBytes = 16 * 1024;
export const maxAndroidReleaseBytes = 1024 ** 3;
export const androidReleaseReceiptName = 'godot-android-release.json';
export const androidBundleReceiptName = 'godot-android-bundle.json';
export const androidPackageName = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u;
export const androidSha256 = /^[a-f0-9]{64}$/u;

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
