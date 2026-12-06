import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, realpath, rm } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { createPrivateStreamer, saveSnapshot } from './private-media.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { inside, regularFile } from './studio-files.mjs';

const run = promisify(execFile);
const tools = { timeout: 30_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true };
const maxBytes = 1024 * 1024 * 1024;
const packageName = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u;
const sha256 = /^[a-f0-9]{64}$/u;
const snapshotId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

export function androidApkIdentity(badging, signature) {
  const applicationId = /^package: name='([^']+)'/mu.exec(badging)?.[1];
  const certificates = [...signature.matchAll(/^Signer #[0-9]+ certificate SHA-256 digest: ([a-f0-9]{64})\r?$/gmu)];
  return { applicationId: packageName.test(applicationId ?? '') ? applicationId : undefined,
    certificateSha256: certificates.length === 1 ? certificates[0][1] : undefined,
    abis: [...(/^native-code:(.*)$/mu.exec(badging)?.[1] ?? '').matchAll(/'([^']+)'/gu)].map(match => match[1]),
    debuggable: /^application-debuggable\r?$/mu.test(badging) };
}

async function inspect(path, { java, aapt2, apksignerJar }, expected) {
  const results = await Promise.allSettled([
    run(aapt2, ['dump', 'badging', path], tools),
    run(aapt2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', path], tools),
    run(java, ['-Xmx512m', '-jar', apksignerJar, 'verify', '--print-certs', path], tools)
  ]);
  if (results.some(result => result.status === 'rejected')) {
    throw new StudioError('Android SDK tools could not verify the APK signature or read its manifest.', 409);
  }
  const [badging, manifest, signature] = results.map(result => result.value.stdout);
  const identity = androidApkIdentity(badging, signature);
  if (identity.applicationId !== expected.applicationId || identity.certificateSha256 !== expected.certificateSha256) {
    throw new StudioError('The APK must match the expected application ID and contain one matching signer.', 409);
  }
  const flags = /^ +A: (?:http:\/\/schemas\.android\.com\/apk\/res\/android:)?(?:debuggable|testOnly|isSplitRequired|requiredSplitTypes|split)(?:\(0x[\da-f]+\))?=(.*)$/gmu;
  if (identity.debuggable || [...manifest.matchAll(flags)].some(([, value]) => !/^(?:false|\(type 0x12\)0x0)(?:\s|$)/u.test(value)) ||
      /^ +E: uses-split\b/mu.test(manifest)) {
    throw new StudioError('Choose a standalone release APK without debug, test-only or split-install flags.', 409);
  }
  const versionCode = /^package: name='[^']+' versionCode='([1-9]\d{0,9})'/mu.exec(badging)?.[1];
  const minSdk = Number(/^(?:minSdkVersion|sdkVersion):'(\d+)'\r?$/mu.exec(badging)?.[1]);
  const targetSdk = Number(/^targetSdkVersion:'(\d+)'\r?$/mu.exec(badging)?.[1]);
  if (!versionCode || !Number.isSafeInteger(minSdk) || minSdk < 1 || !Number.isSafeInteger(targetSdk) || targetSdk < minSdk ||
      !/^(?:leanback-)?launchable-activity: name='[^']+'/mu.test(badging)) {
    throw new StudioError('The APK needs a version code, Android SDK levels and a launchable activity.', 409);
  }
  return { ...expected, versionCode, minSdk, targetSdk, abis: identity.abis };
}

export function createAndroidApks({ sourceDirectory, storageDirectory, aapt2, apksignerJar, java = 'java' }) {
  if (sourceDirectory && (![sourceDirectory, aapt2, apksignerJar].every(value => value && isAbsolute(value)) ||
      (java !== 'java' && !isAbsolute(java)))) {
    throw new Error('Use absolute paths for the Android APK source, aapt2, apksigner JAR and optional Java executable.');
  }
  const stream = createPrivateStreamer();
  let busy = false;

  async function openApk(input) {
    const file = required(input, 'Android APK file', 1024);
    const parts = file.split('/');
    if (extname(file).toLowerCase() !== '.apk' || /[\\:\0]/u.test(file) ||
        parts.some(part => !part || part === '.' || part === '..' || /[. ]$/u.test(part))) {
      throw new StudioError('Choose an APK file relative to the configured Android APK folder.');
    }
    try {
      const root = await realpath(sourceDirectory);
      const path = await realpath(join(root, ...parts));
      if (!inside(root, path)) throw new Error();
      return await regularFile(path);
    } catch {
      throw new StudioError('Choose a readable APK inside the Android APK folder.');
    }
  }

  function stored(evidence) {
    const apk = evidence?.apk;
    if (evidence?.kind !== 'android-apk' || !snapshotId.test(apk?.id ?? '') || !sha256.test(apk.sha256)) {
      throw new StudioError('This revision has no managed Android release APK.', 404);
    }
    return { path: join(storageDirectory, apk.id + '.apk'), size: apk.size, digest: apk.sha256 };
  }

  return {
    canImport: Boolean(sourceDirectory),
    async attach(fields, save) {
      if (!sourceDirectory) throw new StudioError('Android release APK import is unavailable on this host.', 409);
      const applicationId = required(fields.apkApplicationId, 'Expected APK application ID', 200);
      const certificateSha256 = required(fields.apkSigningCertificate, 'APK signing certificate SHA-256', 95).replaceAll(':', '').toLowerCase();
      if (!packageName.test(applicationId) || !sha256.test(certificateSha256)) {
        throw new StudioError('Enter the expected APK application ID and signing certificate SHA-256.');
      }
      if (busy) throw new StudioError('Wait for the current APK import to finish.', 409);
      busy = true;
      const id = randomUUID();
      const path = join(storageDirectory, id + '.apk');
      let snapshot;
      try {
        const { handle, info } = await openApk(fields.androidApkFile);
        try {
          if (!info.size || info.size > maxBytes) throw new StudioError('Choose an APK no larger than 1 GiB.', 413);
          await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
          snapshot = await saveSnapshot(handle, info, path);
        } finally {
          await handle.close();
        }
        const metadata = await inspect(path, { java, aapt2, apksignerJar }, { applicationId, certificateSha256 });
        const evidence = { kind: 'android-apk', platform: 'android', hostedPackage: true, ...metadata, apk: { id, ...snapshot } };
        await stream.verify(stored(evidence));
        return await save(evidence);
      } catch (error) {
        if (snapshot) await rm(path, { force: true });
        throw error;
      } finally {
        busy = false;
      }
    },
    verify: evidence => stream.verify(stored(evidence)),
    stage: (evidence, destination) => stream.withVerified(stored(evidence), async (handle, info) => {
      const snapshot = await saveSnapshot(handle, info, destination);
      if (snapshot.sha256 !== evidence.apk.sha256) throw new StudioError('The APK changed while it was staged.', 409);
    }),
    serve: (request, response, evidence) => stream(request, response, {
      ...stored(evidence), type: 'application/vnd.android.package-archive',
      disposition: `attachment; filename="gamebrain-${evidence.apk.id}.apk"`
    })
  };
}
