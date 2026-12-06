import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { extname, isAbsolute, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { androidPackageName, androidSha256, mappedAndroidPackagePath, maxAndroidReleaseBytes, readGodotAndroidReceipt } from './godot-android-receipt.mjs';
import { createPrivateStreamer, saveSnapshot } from './private-media.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { inside, regularFile } from './studio-files.mjs';

const execute = promisify(execFile);
const verifier = fileURLToPath(new URL('./AndroidBundleAudit.java', import.meta.url));
const snapshotId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

export function expectedAndroidBundleIdentity(application, certificate) {
  const applicationId = required(application, 'Expected Android package name', 200);
  const certificateSha256 = required(certificate, 'Upload certificate SHA-256', 95).replaceAll(':', '').toLowerCase();
  if (!androidPackageName.test(applicationId) || !androidSha256.test(certificateSha256)) {
    throw new StudioError('Enter the expected Android package name and its SHA-256 upload certificate fingerprint.');
  }
  return { applicationId, certificateSha256 };
}

export async function inspectAndroidReleaseBundle(path, manifestPath, { bundletool, java = 'java' }, { applicationId, certificateSha256 }) {
  const run = args => execute(java, ['-Xmx512m', ...args], { timeout: 120_000, maxBuffer: 1024 * 1024, windowsHide: true });
  async function audit(...args) {
    try {
      return (await run([verifier, ...args])).stdout;
    } catch (error) {
      const message = typeof error.stderr === 'string' ? error.stderr.split(/\r?\n/u).find(line => line.startsWith('Bundle audit: ')) : undefined;
      throw new StudioError(message?.slice(14, 210) || 'Java could not verify the bundle signature or manifest.', 409);
    }
  }
  await audit('signature', path, certificateSha256);
  let version;
  let manifest;
  try {
    const argumentsFor = ['-jar', bundletool];
    version = (await run([...argumentsFor, 'version'])).stdout.trim();
    if (!/^\d+\.\d+\.\d+$/u.test(version)) throw new Error();
    await run([...argumentsFor, 'validate', '--bundle=' + path]);
    manifest = (await run([...argumentsFor, 'dump', 'manifest', '--bundle=' + path])).stdout;
  } catch {
    throw new StudioError('Bundletool could not validate the AAB. Check the file, Java and the configured bundletool JAR.', 409);
  }
  await writeFile(manifestPath, manifest, { mode: 0o600, flag: 'wx' });
  const metadata = JSON.parse(await audit('manifest', manifestPath, applicationId));
  return { applicationId, certificateSha256, bundletoolVersion: version, ...metadata };
}

export function createAndroidBundles({ sourceDirectory, storageDirectory, workerPackageDirectory, bundletool, java = 'java' }) {
  if (Boolean(sourceDirectory) !== Boolean(bundletool) || (sourceDirectory && (!isAbsolute(sourceDirectory) || !isAbsolute(bundletool))) ||
      (java !== 'java' && !isAbsolute(java))) {
    throw new Error('Use absolute paths for the Android bundle source, bundletool JAR and optional Java executable.');
  }
  const stream = createPrivateStreamer();
  let busy = false;

  async function openImport(input, extension, label) {
    const file = required(input, 'Android ' + label + ' file', 1024);
    const parts = file.split('/');
    if (extname(file).toLowerCase() !== extension || /[\\:\u0000-\u001f\u007f]/u.test(file) ||
        parts.some(part => !part || part === '.' || part === '..' || /[. ]$/u.test(part))) {
      throw new StudioError('Choose an ' + label + ' file relative to the configured Android bundle folder.');
    }
    try {
      const root = await realpath(sourceDirectory);
      const path = await realpath(join(root, ...parts));
      if (!inside(root, path)) throw new Error();
      return await regularFile(path);
    } catch {
      throw new StudioError('Choose a readable ' + label + ' inside the Android bundle folder.');
    }
  }

  function storedBundle(evidence) {
    const bundle = evidence?.bundle;
    if (evidence?.kind !== 'android-bundle' || !bundle || !androidSha256.test(bundle.sha256) ||
        (!evidence.networkBuild && !snapshotId.test(bundle.id))) {
      throw new StudioError('This revision has no private Android App Bundle.', 404);
    }
    const path = evidence.networkBuild ? mappedAndroidPackagePath(workerPackageDirectory, evidence, 'aab') : join(storageDirectory, bundle.id + '.aab');
    return { path, size: bundle.size, digest: bundle.sha256 };
  }

  return {
    canImport: Boolean(sourceDirectory),
    async attach(fields, save) {
      if (!sourceDirectory) throw new StudioError('Android App Bundle import is unavailable on this host.', 409);
      const receiptPath = fields.androidBundleReceiptFile?.trim();
      if (receiptPath && fields.androidBundleFile?.trim()) throw new StudioError('Choose the Godot receipt or the AAB file.');
      if (busy) throw new StudioError('Studio is already verifying an Android App Bundle. Try again when it finishes.', 429);
      busy = true;
      const id = randomUUID();
      const path = join(storageDirectory, id + '.aab');
      const manifest = join(storageDirectory, id + '.xml');
      let retained = false;
      let handle;
      try {
        const receipt = receiptPath && await readGodotAndroidReceipt(openImport, receiptPath, 'aab');
        const expected = expectedAndroidBundleIdentity(fields.androidApplicationId?.trim() || receipt?.application.applicationId,
          fields.androidUploadCertificate);
        if (receipt && (receipt.application.applicationId !== expected.applicationId ||
            receipt.application.certificateSha256 !== expected.certificateSha256)) {
          throw new StudioError('The Godot receipt must match the expected application ID and upload certificate.', 409);
        }
        const input = receipt ? posix.join(posix.dirname(receiptPath), receipt.artifact.file) : fields.androidBundleFile;
        const source = await openImport(input, '.aab', 'AAB');
        handle = source.handle;
        if (source.info.size < 22 || source.info.size > maxAndroidReleaseBytes) throw new StudioError('Choose an Android App Bundle within the 1 GiB import limit.');
        await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
        const snapshot = await saveSnapshot(handle, source.info, path);
        if (receipt && (snapshot.sha256 !== receipt.artifact.sha256 || snapshot.size !== receipt.artifact.size)) {
          throw new StudioError('The AAB bytes do not match the Godot release receipt.', 409);
        }
        const metadata = await inspectAndroidReleaseBundle(path, manifest, { bundletool, java }, expected);
        if (receipt && (metadata.versionCode !== receipt.application.versionCode || metadata.minSdk !== receipt.application.minSdk ||
            metadata.targetSdk !== receipt.application.targetSdk)) {
          throw new StudioError('The inspected AAB metadata does not match the Godot release receipt.', 409);
        }
        const result = await save({ kind: 'android-bundle', platform: 'android', ...metadata,
          ...(receipt && { godotRelease: receipt.evidence }), bundle: { id, ...snapshot }, checkedAt: new Date().toISOString() });
        retained = true;
        return result;
      } finally {
        try {
          await Promise.all([handle?.close(), rm(manifest, { force: true }), !retained && rm(path, { force: true })]);
        } finally {
          busy = false;
        }
      }
    },
    verify(evidence) { return stream.verify(storedBundle(evidence)); },
    stage: (evidence, destination) => stream.withVerified(storedBundle(evidence), async (handle, info) => {
      const snapshot = await saveSnapshot(handle, info, destination);
      if (snapshot.sha256 !== evidence.bundle.sha256) throw new StudioError('The App Bundle changed while it was staged.', 409);
    }),
    serve(request, response, evidence) {
      return stream(request, response, { ...storedBundle(evidence),
        type: 'application/octet-stream', disposition: 'attachment; filename="gamebrain-upload.aab"' });
    }
  };
}
