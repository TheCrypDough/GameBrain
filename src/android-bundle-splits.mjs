import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { fingerprintFile } from './private-media.mjs';
import { regularFile } from './studio-files.mjs';

const execute = promisify(execFile);
const options = { windowsHide: true, maxBuffer: 1024 * 1024 };
const maxSplitBytes = 2 * 1024 ** 3;

async function fingerprint(path, limit) {
  const { handle, info } = await regularFile(path);
  try {
    if (info.size < 1 || info.size > limit) throw new Error('An Android bundle test file exceeds its size limit or is empty.');
    return await fingerprintFile(handle, info);
  } finally {
    await handle.close();
  }
}

export function createAndroidBundleTestTools({ bundletool, java = 'java', adbPath, serial }) {
  if (!bundletool || !adbPath || !serial) return undefined;
  if (!isAbsolute(bundletool) || (java !== 'java' && !isAbsolute(java))) {
    throw new Error('Configure absolute bundletool JAR and optional Java paths for Android tests.');
  }
  const bundleCommand = (operation, args, timeout = 30_000) =>
    execute(java, ['-Xmx1g', '-jar', bundletool, operation, ...args], { ...options, timeout });
  const keytool = java === 'java' ? 'keytool' : join(dirname(java), process.platform === 'win32' ? 'keytool.exe' : 'keytool');

  return {
    async deviceSpec(path) {
      try {
        const { stdout } = await bundleCommand('version', []);
        const version = stdout.trim();
        if (!/^\d+\.\d+\.\d+$/u.test(version)) throw new Error();
        await bundleCommand('get-device-spec', [`--output=${path}`, ...(adbPath === 'adb' ? [] : [`--adb=${adbPath}`]), `--device-id=${serial}`]);
        const { sha256 } = await fingerprint(path, 64 * 1024);
        return { version, sha256 };
      } catch {
        throw new Error('Bundletool could not read a device specification from the configured emulator.');
      }
    },
    async prepare(directory, bundle, spec) {
      const password = join(directory, 'test-password');
      const key = join(directory, 'test.p12');
      const apkSet = join(directory, 'derived.apks');
      const splits = join(directory, 'splits');
      await writeFile(password, randomBytes(24).toString('hex') + '\n', { flag: 'wx', mode: 0o600 });
      try {
        await execute(keytool, ['-genkeypair', '-keystore', key, '-storepass:file', password, '-storetype', 'PKCS12',
          '-alias', 'test', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '2', '-dname', 'CN=GameBrain local Android test'],
        { ...options, timeout: 30_000 }).catch(() => { throw new Error('Java could not make a temporary Android test signing key.'); });
        try {
          await bundleCommand('build-apks', [`--bundle=${bundle}`, `--output=${apkSet}`, `--device-spec=${spec}`,
            `--ks=${key}`, '--ks-key-alias=test', `--ks-pass=file:${password}`], 240_000);
          await mkdir(splits, { mode: 0o700 });
          await bundleCommand('extract-apks', [`--apks=${apkSet}`, `--output-dir=${splits}`, `--device-spec=${spec}`], 120_000);
        } catch {
          throw new Error('Bundletool could not generate APK splits for the reviewed App Bundle and emulator.');
        }
      } finally {
        await Promise.all([rm(password, { force: true }), rm(key, { force: true })]);
      }
      const files = (await readdir(splits, { withFileTypes: true })).sort((left, right) => left.name.localeCompare(right.name, 'en'));
      if (!files.length || files.length > 128 || files.some(file => !file.isFile() || !/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,150}\.apk$/u.test(file.name))) {
        throw new Error('Bundletool did not return a supported set of APK splits.');
      }
      const apkSetFingerprint = await fingerprint(apkSet, maxSplitBytes);
      const paths = files.map(file => join(splits, file.name));
      return { paths, apkSetSha256: apkSetFingerprint.sha256, splitCount: paths.length };
    }
  };
}
