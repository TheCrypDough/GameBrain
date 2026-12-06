import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, realpath, rm } from 'node:fs/promises';
import { extname, isAbsolute, join, posix } from 'node:path';
import { promisify } from 'node:util';
import { androidAbis } from './android-emulator.mjs';
import { createPrivateStreamer, saveSnapshot } from './private-media.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { nativeArtifactLimits } from './staged-workspace.mjs';
import { assertPortablePaths, inside, readChunks, regularFile } from './studio-files.mjs';

const run = promisify(execFile);
const tools = { timeout: 30_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true };
const maxBytes = 1024 * 1024 * 1024;
const packageName = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u;
const sha256 = /^[a-f0-9]{64}$/u;
const snapshotId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const maxReceiptBytes = 16 * 1024;

function parseGodotReleaseReceipt(bytes) {
  const invalid = () => new StudioError('Choose a valid Godot Android release receipt.', 409);
  let receipt;
  try {
    receipt = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw invalid();
  }
  const { engine, version, preset, sourceSha256, smoke, application, apk } = receipt ?? {};
  if (engine !== 'godot' || typeof version !== 'string' || !/^4\.\d+(?:\.[\w-]+)+$/u.test(version) || version.length > 180 ||
      typeof preset !== 'string' || !preset.trim() || preset.length > 100 || /[\u0000-\u001f\u007f]/u.test(preset) ||
      typeof sourceSha256 !== 'string' || !sha256.test(sourceSha256) || smoke?.passed !== true ||
      typeof smoke.resource !== 'string' || !/^res:\/\/[^\\\r\n]+\.gd$/u.test(smoke.resource) || smoke.resource.length > 510 ||
      apk?.file !== 'game.apk' || !Number.isSafeInteger(apk.size) || apk.size < 1 || apk.size > maxBytes ||
      typeof apk.sha256 !== 'string' || !sha256.test(apk.sha256) ||
      typeof application?.applicationId !== 'string' || !packageName.test(application.applicationId) ||
      typeof application.certificateSha256 !== 'string' || !sha256.test(application.certificateSha256) ||
      typeof application.versionCode !== 'string' || !/^[1-9]\d{0,9}$/u.test(application.versionCode) ||
      !Number.isSafeInteger(application.minSdk) || application.minSdk < 1 ||
      !Number.isSafeInteger(application.targetSdk) || application.targetSdk < application.minSdk ||
      !Array.isArray(application.abis) || !application.abis.length ||
      application.abis.some(abi => !androidAbis.includes(abi)) || new Set(application.abis).size !== application.abis.length) {
    throw invalid();
  }
  return { application, apk, evidence: { version, preset, sourceSha256, smoke: { resource: smoke.resource, passed: true },
    receiptSha256: createHash('sha256').update(bytes).digest('hex') } };
}

export function androidSteamFiles(evidence) {
  const files = [{ path: 'game.apk', bytes: evidence.apk.size, sha256: evidence.apk.sha256 }];
  return files.concat((evidence.steamObbs ?? []).map(({ name, size, sha256 }) =>
    ({ path: 'obb/' + name, bytes: size, sha256 })));
}

export function androidApkIdentity(badging, signature) {
  const applicationId = /^package: name='([^']+)'/mu.exec(badging)?.[1];
  const certificates = [...signature.matchAll(/^Signer #[0-9]+ certificate SHA-256 digest: ([a-f0-9]{64})\r?$/gmu)];
  return { applicationId: packageName.test(applicationId ?? '') ? applicationId : undefined,
    certificateSha256: certificates.length === 1 ? certificates[0][1] : undefined,
    abis: [...(/^native-code:(.*)$/mu.exec(badging)?.[1] ?? '').matchAll(/'([^']+)'/gu)].map(match => match[1]),
    debuggable: /^application-debuggable\r?$/mu.test(badging) };
}

export function expectedAndroidApkIdentity(application, certificate) {
  const applicationId = required(application, 'Expected APK application ID', 200);
  const certificateSha256 = required(certificate, 'APK signing certificate SHA-256', 95).replaceAll(':', '').toLowerCase();
  if (!packageName.test(applicationId) || !sha256.test(certificateSha256)) {
    throw new StudioError('Enter the expected APK application ID and signing certificate SHA-256.');
  }
  return { applicationId, certificateSha256 };
}

export function hasAndroidLauncherAlias(manifest, applicationId, targetSdk) {
  const root = { depth: -1, children: [] };
  const stack = [root];
  for (const line of manifest.split(/\r?\n/u)) {
    const element = /^( +)E: ([\w-]+)\b/u.exec(line);
    if (element) {
      const depth = element[1].length;
      while (stack.at(-1).depth >= depth) stack.pop();
      const node = { tag: element[2], depth, attributes: new Map(), children: [] };
      stack.at(-1).children.push(node);
      stack.push(node);
      continue;
    }
    const attribute = /^( +)A: (?:http:\/\/schemas\.android\.com\/apk\/res\/android:|android:)(name|enabled|exported|targetActivity)(?:\(0x[\da-f]+\))?=(.*)$/u.exec(line);
    const node = stack.at(-1);
    if (attribute && node.attributes && attribute[1].length > node.depth) node.attributes.set(attribute[2], attribute[3]);
  }
  const app = root.children.find(item => item.tag === 'manifest')?.children.find(item => item.tag === 'application');
  const string = (node, name) => /^"([^"]+)"/u.exec(node.attributes.get(name) ?? '')?.[1];
  const isTrue = value => /^(?:true|\(type 0x12\)0x(?:1|ffffffff))(?:\s|$)/iu.test(value);
  const enabled = node => !node.attributes.has('enabled') || isTrue(node.attributes.get('enabled'));
  const qualified = name => name?.startsWith('.') ? applicationId + name :
    name && (name.includes('.') ? name : applicationId + '.' + name);
  if (!app || !enabled(app)) return false;
  const targets = new Set(app.children.filter(item => item.tag === 'activity' && enabled(item)).map(item => qualified(string(item, 'name'))));
  const launcherCategories = ['android.intent.category.LAUNCHER', 'android.intent.category.LEANBACK_LAUNCHER'];
  // Some AAPT2 versions omit a launcher reported through an activity-alias in badging.
  return app.children.some(alias => alias.tag === 'activity-alias' && enabled(alias) && string(alias, 'name') &&
    (isTrue(alias.attributes.get('exported')) || (!alias.attributes.has('exported') && targetSdk < 31)) &&
    string(alias, 'targetActivity') && targets.has(qualified(string(alias, 'targetActivity'))) &&
    alias.children.some(filter => filter.tag === 'intent-filter' &&
      filter.children.some(item => item.tag === 'action' && string(item, 'name') === 'android.intent.action.MAIN') &&
      filter.children.some(item => item.tag === 'category' && launcherCategories.includes(string(item, 'name')))));
}

export async function inspectAndroidReleaseApk(path, { java, aapt2, apksignerJar }, expected) {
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
      !(/^(?:leanback-)?launchable-activity: name='[^']+'/mu.test(badging) || hasAndroidLauncherAlias(manifest, expected.applicationId, targetSdk))) {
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

  async function openImport(input, extension, label) {
    const file = required(input, 'Android ' + label + ' file', 1024);
    const parts = file.split('/');
    if (extname(file).toLowerCase() !== extension || /[\\:\u0000-\u001f\u007f]/u.test(file) ||
        parts.some(part => !part || part === '.' || part === '..' || /[. ]$/u.test(part))) {
      throw new StudioError('Choose an ' + label + ' file relative to the configured Android APK folder.');
    }
    try {
      const root = await realpath(sourceDirectory);
      const path = await realpath(join(root, ...parts));
      if (!inside(root, path)) throw new Error();
      return await regularFile(path);
    } catch {
      throw new StudioError('Choose a readable ' + label + ' inside the Android APK folder.');
    }
  }

  function stored(evidence) {
    const apk = evidence?.apk;
    if (evidence?.kind !== 'android-apk' || !snapshotId.test(apk?.id ?? '') || !sha256.test(apk.sha256)) {
      throw new StudioError('This revision has no managed Android release APK.', 404);
    }
    return { path: join(storageDirectory, apk.id + '.apk'), size: apk.size, digest: apk.sha256 };
  }

  const obbPath = (id, index) => join(storageDirectory, `${id}-${index}.obb`);

  async function readGodotReleaseReceipt(path) {
    const { handle, info } = await openImport(path, '.json', 'Godot release receipt');
    try {
      if (info.size < 1 || info.size > maxReceiptBytes) throw new StudioError('Use a Godot release receipt up to 16 KiB.', 413);
      const chunks = [];
      for await (const chunk of readChunks(handle, 0, info.size - 1)) chunks.push(chunk);
      const current = await handle.stat();
      if (current.size !== info.size || current.mtimeMs !== info.mtimeMs || current.ctimeMs !== info.ctimeMs) {
        throw new StudioError('The Godot release receipt changed during import.', 409);
      }
      return parseGodotReleaseReceipt(Buffer.concat(chunks));
    } finally {
      await handle.close();
    }
  }

  return {
    canImport: Boolean(sourceDirectory),
    async attach(fields, save) {
      if (!sourceDirectory) throw new StudioError('Android release APK import is unavailable on this host.', 409);
      const receiptPath = fields.androidApkReceiptFile?.trim();
      if (receiptPath && fields.androidApkFile?.trim()) throw new StudioError('Choose the Godot receipt or the APK file.');
      const expansionPaths = fields.apkSteamObbFiles?.trim() ? required(fields.apkSteamObbFiles, 'Steam OBB files', 4096)
        .split(/\r?\n/u).map(path => path.trim()).filter(Boolean) : [];
      const names = expansionPaths.map(path => posix.basename(path));
      assertPortablePaths(names.map(name => ({ path: name })));
      if (new Set(names).size !== names.length) throw new StudioError('Use distinct filenames for the Steam OBB files.');
      if (busy) throw new StudioError('Wait for the current APK import to finish.', 409);
      busy = true;
      const id = randomUUID();
      const path = join(storageDirectory, id + '.apk');
      const savedPaths = [];
      try {
        const receipt = receiptPath && await readGodotReleaseReceipt(receiptPath);
        const expected = expectedAndroidApkIdentity(fields.apkApplicationId?.trim() || receipt?.application.applicationId,
          fields.apkSigningCertificate);
        if (receipt && (receipt.application.applicationId !== expected.applicationId ||
            receipt.application.certificateSha256 !== expected.certificateSha256)) {
          throw new StudioError('The Godot receipt must match the expected application ID and signing certificate.', 409);
        }
        const apkInput = receipt ? posix.join(posix.dirname(receiptPath), receipt.apk.file) : fields.androidApkFile;
        const { handle, info } = await openImport(apkInput, '.apk', 'APK');
        let snapshot;
        try {
          if (!info.size || info.size > maxBytes) throw new StudioError('Choose an APK no larger than 1 GiB.', 413);
          await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
          snapshot = await saveSnapshot(handle, info, path);
          savedPaths.push(path);
        } finally {
          await handle.close();
        }
        if (receipt && (snapshot.sha256 !== receipt.apk.sha256 || snapshot.size !== receipt.apk.size)) {
          throw new StudioError('The APK bytes do not match the Godot release receipt.', 409);
        }
        const metadata = await inspectAndroidReleaseApk(path, { java, aapt2, apksignerJar }, expected);
        if (receipt && (metadata.versionCode !== receipt.application.versionCode || metadata.minSdk !== receipt.application.minSdk ||
            metadata.targetSdk !== receipt.application.targetSdk ||
            [...metadata.abis].sort().join(',') !== [...receipt.application.abis].sort().join(','))) {
          throw new StudioError('The inspected APK metadata does not match the Godot release receipt.', 409);
        }
        const steamObbs = [];
        let remaining = nativeArtifactLimits.bytes - snapshot.size;
        for (const [index, input] of expansionPaths.entries()) {
          const { handle, info } = await openImport(input, '.obb', 'OBB');
          try {
            if (!info.size || info.size > remaining) throw new StudioError('Use nonempty OBB files and keep the full package within 8 GiB.', 413);
            const destination = obbPath(id, index);
            steamObbs.push({ name: names[index], ...await saveSnapshot(handle, info, destination) });
            savedPaths.push(destination);
            remaining -= info.size;
          } finally {
            await handle.close();
          }
        }
        const evidence = { kind: 'android-apk', platform: 'android', hostedPackage: true, ...metadata, apk: { id, ...snapshot },
          ...(receipt && { godotRelease: receipt.evidence }),
          ...(steamObbs.length && { steamObbs }) };
        await stream.verify(stored(evidence));
        return await save(evidence);
      } catch (error) {
        await Promise.all(savedPaths.map(file => rm(file, { force: true })));
        throw error;
      } finally {
        busy = false;
      }
    },
    async steamFiles(evidence) {
      const apk = stored(evidence);
      const files = androidSteamFiles(evidence);
      assertPortablePaths(files);
      for (const [index, file] of files.entries()) {
        file.source = index ? obbPath(evidence.apk.id, index - 1) : apk.path;
        await stream.verify({ path: file.source, size: file.bytes, digest: file.sha256 });
      }
      return files;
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
