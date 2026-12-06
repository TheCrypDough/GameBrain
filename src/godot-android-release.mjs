import { execFile } from 'node:child_process';
import { lstat, mkdir, mkdtemp, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expectedAndroidApkIdentity, inspectAndroidReleaseApk } from './android-apk.mjs';
import { runGodotSmoke } from './godot-smoke.mjs';
import { checkGodotExportPreset, readGodotExportPlan, runGodot } from './godot-web.mjs';
import { fingerprintFile } from './private-media.mjs';
import { omitBrowserBuildSource, sourceFilesDigest, stageWorkspace } from './staged-workspace.mjs';
import { inside, regularFile } from './studio-files.mjs';

const execute = promisify(execFile);
const sdkOptions = { timeout: 60_000, maxBuffer: 1024 * 1024, windowsHide: true };
const apkName = 'game.apk';
export const androidReleaseReceiptName = 'godot-android-release.json';

export async function buildGodotAndroidRelease({ directory, outputDirectory, applicationId, certificateSha256,
  preset = 'Android Release', executable = process.env.GAMEBRAIN_GODOT ?? 'godot', tools, signing }) {
  const expected = expectedAndroidApkIdentity(applicationId, certificateSha256);
  const { java = 'java', aapt2, apksignerJar, zipalign } = tools ?? {};
  if (![aapt2, apksignerJar, zipalign].every(value => value && isAbsolute(value)) ||
      (java !== 'java' && !isAbsolute(java))) throw new Error('Configure absolute Android Build Tools paths and a JDK.');
  const { keystore, alias, passwordFile } = signing ?? {};
  if (!keystore || !passwordFile || !isAbsolute(keystore) || !isAbsolute(passwordFile) || !alias?.trim()) {
    throw new Error('Configure the release keystore, alias and password file on the signing host.');
  }
  const root = await realpath(directory);
  const outputPath = resolve(outputDirectory);
  const parent = await realpath(dirname(outputPath));
  const output = join(parent, basename(outputPath));
  if (output === root || inside(root, output)) throw new Error('Choose a new output directory outside the Godot project.');
  const existing = await lstat(output).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) throw new Error('Choose a new output directory for the signed release.');

  const [keyPath, passPath] = await Promise.all([realpath(keystore), realpath(passwordFile)]);
  if ([keyPath, passPath].some(path => path === root || inside(root, path))) {
    throw new Error('Keep the release keystore and password file outside the Godot project.');
  }
  for (const path of [keyPath, passPath]) {
    const { handle } = await regularFile(path);
    await handle.close();
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(?:GAMEBRAIN_ANDROID_RELEASE_|GODOT_ANDROID_KEYSTORE_)/iu.test(name)));
  env.ADB_SERVER_SOCKET = 'tcp:127.0.0.1:0';
  const scratch = await mkdtemp(join(parent, '.gamebrain-android-release-'));
  try {
    const project = join(scratch, 'project');
    const files = await stageWorkspace(root, project, null, omitBrowserBuildSource('godot'));
    const plan = await readGodotExportPlan(project, preset);
    await checkGodotExportPreset(executable, scratch, project, plan.preset, 'Android', 'unsigned-apk', env);
    await runGodot(executable, ['--headless', '--path', project, '--import'], project, 5 * 60_000, env);
    const smoke = await runGodotSmoke({ directory: project, entry: plan.script, executable, env });
    const unsigned = join(scratch, 'unsigned.apk');
    const aligned = join(scratch, 'aligned.apk');
    const apk = join(scratch, apkName);
    await runGodot(executable, ['--headless', '--path', project, '--export-release', plan.preset, unsigned], project, 5 * 60_000, env);
    await execute(zipalign, ['-P', '16', '4', unsigned, aligned], sdkOptions)
      .catch(() => { throw new Error('Android zipalign could not prepare the unsigned release APK.'); });
    await execute(java, ['-Xmx512m', '-jar', apksignerJar, 'sign', '--ks', keyPath, '--ks-key-alias', alias,
      '--ks-pass', `file:${passPath}`, '--out', apk, aligned], sdkOptions)
      .catch(() => { throw new Error('Android apksigner could not sign with the configured keystore and alias.'); });
    await execute(zipalign, ['-c', '-P', '16', '4', apk], sdkOptions)
      .catch(() => { throw new Error('The signed APK failed the Android ZIP alignment check.'); });
    const application = await inspectAndroidReleaseApk(apk, { java, aapt2, apksignerJar }, expected);
    const { handle, info } = await regularFile(apk);
    let artifact;
    try {
      if (!info.size || info.size > 1024 ** 3) throw new Error('Choose an APK no larger than 1 GiB for Studio review.');
      artifact = await fingerprintFile(handle, info);
    } finally {
      await handle.close();
    }
    const receipt = { engine: 'godot', version: smoke.version, preset: plan.preset, sourceSha256: sourceFilesDigest(files),
      smoke: { resource: smoke.resource, passed: true }, application, apk: { file: apkName, ...artifact } };
    const receiptFile = join(scratch, androidReleaseReceiptName);
    await writeFile(receiptFile, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
    await mkdir(output, { mode: 0o700 });
    let placedApk = false;
    try {
      await rename(apk, join(output, apkName));
      placedApk = true;
      await rename(receiptFile, join(output, androidReleaseReceiptName));
    } catch (error) {
      if (placedApk) await rm(join(output, apkName), { force: true });
      await rmdir(output);
      throw error;
    }
    return receipt;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [directory, outputDirectory, applicationId, certificateSha256, preset] = process.argv.slice(2);
  const env = process.env;
  try {
    if (!directory || !outputDirectory || !applicationId || !certificateSha256) {
      throw new Error('Usage: npm run build:godot-android-release -- <project> <new-output-directory> <application-id> <certificate-sha256> [preset]');
    }
    const receipt = await buildGodotAndroidRelease({ directory, outputDirectory, applicationId, certificateSha256, preset,
      tools: { java: env.GAMEBRAIN_ANDROID_JAVA, aapt2: env.GAMEBRAIN_ANDROID_AAPT2,
        apksignerJar: env.GAMEBRAIN_ANDROID_APKSIGNER_JAR, zipalign: env.GAMEBRAIN_ANDROID_ZIPALIGN },
      signing: { keystore: env.GAMEBRAIN_ANDROID_RELEASE_KEYSTORE, alias: env.GAMEBRAIN_ANDROID_RELEASE_ALIAS,
        passwordFile: env.GAMEBRAIN_ANDROID_RELEASE_PASSWORD_FILE } });
    console.log(JSON.stringify(receipt, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
