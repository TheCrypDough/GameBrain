import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createPrivateStreamer, saveSnapshot } from './private-media.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { inside, regularFile } from './studio-files.mjs';

const execute = promisify(execFile);
const verifier = fileURLToPath(new URL('./AndroidBundleAudit.java', import.meta.url));
const maxBytes = 1024 * 1024 * 1024;
const packageName = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u;
const sha256 = /^[a-f0-9]{64}$/u;
const snapshotId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

export function createAndroidBundles({ sourceDirectory, storageDirectory, bundletool, java = 'java' }) {
  if (Boolean(sourceDirectory) !== Boolean(bundletool) || (sourceDirectory && (!isAbsolute(sourceDirectory) || !isAbsolute(bundletool))) ||
      (java !== 'java' && !isAbsolute(java))) {
    throw new Error('Use absolute paths for the Android bundle source, bundletool JAR and optional Java executable.');
  }
  const stream = createPrivateStreamer();
  let busy = false;
  const run = args => execute(java, ['-Xmx512m', ...args], { timeout: 120_000, maxBuffer: 1024 * 1024, windowsHide: true });

  async function openBundle(input) {
    const file = required(input, 'Android bundle file', 1024);
    const parts = file.split('/');
    if (extname(file).toLowerCase() !== '.aab' || /[\\:\0]/u.test(file) || parts.some(part => !part || part === '.' || part === '..')) {
      throw new StudioError('Choose an AAB file relative to the configured Android bundle folder.');
    }
    try {
      const root = await realpath(sourceDirectory);
      const path = await realpath(join(root, ...parts));
      if (!inside(root, path)) throw new Error();
      return await regularFile(path);
    } catch {
      throw new StudioError('Choose a readable AAB inside the Android bundle folder.');
    }
  }

  async function audit(...args) {
    try {
      return (await run([verifier, ...args])).stdout;
    } catch (error) {
      const message = typeof error.stderr === 'string' ? error.stderr.split(/\r?\n/u).find(line => line.startsWith('Bundle audit: ')) : undefined;
      throw new StudioError(message?.slice(14, 210) || 'Java could not verify the bundle signature or manifest.', 409);
    }
  }

  async function inspect(path, manifestPath, applicationId, certificateSha256) {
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
    return { bundletoolVersion: version, ...metadata };
  }

  function storedBundle(evidence) {
    const bundle = evidence?.bundle;
    if (evidence?.kind !== 'android-bundle' || !snapshotId.test(bundle?.id ?? '') || !sha256.test(bundle.sha256)) {
      throw new StudioError('This revision has no private Android App Bundle.', 404);
    }
    return { path: join(storageDirectory, bundle.id + '.aab'), size: bundle.size, digest: bundle.sha256 };
  }

  return {
    canImport: Boolean(sourceDirectory),
    async attach(fields, save) {
      if (!sourceDirectory) throw new StudioError('Android App Bundle import is unavailable on this host.', 409);
      const applicationId = required(fields.androidApplicationId, 'Expected Android package name', 200);
      const certificateSha256 = required(fields.androidUploadCertificate, 'Upload certificate SHA-256', 95).replaceAll(':', '').toLowerCase();
      if (!packageName.test(applicationId) || !sha256.test(certificateSha256)) {
        throw new StudioError('Enter the expected Android package name and its SHA-256 upload certificate fingerprint.');
      }
      if (busy) throw new StudioError('Studio is already verifying an Android App Bundle. Try again when it finishes.', 429);
      busy = true;
      const id = randomUUID();
      const path = join(storageDirectory, id + '.aab');
      const manifest = join(storageDirectory, id + '.xml');
      let retained = false;
      let handle;
      try {
        const source = await openBundle(fields.androidBundleFile);
        handle = source.handle;
        if (source.info.size < 22 || source.info.size > maxBytes) throw new StudioError('Choose an Android App Bundle within the 1 GiB import limit.');
        await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
        const snapshot = await saveSnapshot(handle, source.info, path);
        const metadata = await inspect(path, manifest, applicationId, certificateSha256);
        const result = await save({ kind: 'android-bundle', platform: 'android', applicationId, certificateSha256,
          ...metadata, bundle: { id, ...snapshot }, checkedAt: new Date().toISOString() });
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
    serve(request, response, evidence) {
      return stream(request, response, { ...storedBundle(evidence),
        type: 'application/octet-stream', disposition: 'attachment; filename="gamebrain-upload.aab"' });
    }
  };
}
