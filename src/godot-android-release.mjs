import { execFile } from 'node:child_process';
import { lstat, mkdir, mkdtemp, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expectedAndroidApkIdentity, inspectAndroidReleaseApk } from './android-apk.mjs';
import { expectedAndroidBundleIdentity, inspectAndroidReleaseBundle } from './android-bundle.mjs';
import { androidBundleReceiptName, androidReleaseReceiptName, maxAndroidReleaseBytes } from './godot-android-receipt.mjs';
import { runGodotSmoke } from './godot-smoke.mjs';
import { checkGodotExportPreset, readGodotExportPlan, runGodot } from './godot-web.mjs';
import { fingerprintFile } from './private-media.mjs';
import { maxStagedBytes, maxStagedEntries, omitBrowserBuildSource, sourceFilesDigest, stageWorkspace } from './staged-workspace.mjs';
import { inside, regularFile } from './studio-files.mjs';

const execute = promisify(execFile);
const sdkOptions = { timeout: 60_000, maxBuffer: 1024 * 1024, windowsHide: true };
export { androidReleaseReceiptName } from './godot-android-receipt.mjs';

export async function buildGodotAndroidRelease({ directory, outputDirectory, applicationId, certificateSha256, format = 'apk',
  preset = format === 'aab' ? 'Google Play Release' : 'Android Release', executable = process.env.GAMEBRAIN_GODOT ?? 'godot', tools, signing }) {
  if (format !== 'apk' && format !== 'aab') throw new Error('Choose an APK or Android App Bundle.');
  const bundle = format === 'aab';
  const expected = (bundle ? expectedAndroidBundleIdentity : expectedAndroidApkIdentity)(applicationId, certificateSha256);
  const { java = 'java', aapt2, apksignerJar, zipalign, bundletool } = tools ?? {};
  const requiredTools = bundle ? [bundletool] : [aapt2, apksignerJar, zipalign];
  if (!requiredTools.every(value => value && isAbsolute(value)) ||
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
  const artifactName = `game.${format}`;
  const artifactKey = bundle ? 'bundle' : 'apk';
  const receiptName = bundle ? androidBundleReceiptName : androidReleaseReceiptName;
  const scratch = await mkdtemp(join(parent, '.gamebrain-android-release-'));
  try {
    const project = join(scratch, 'project');
    const omit = omitBrowserBuildSource('godot');
    const files = await stageWorkspace(root, project, null, (name, parents) => omit(name, parents) ||
      (bundle && (name === '.gradle' || (name === 'build' && parents.at(-1) === 'build'))),
    bundle ? { bytes: maxStagedBytes, entries: maxStagedEntries, preserveExecutable: true } : undefined);
    const plan = await readGodotExportPlan(project, preset);
    const presetLog = await checkGodotExportPreset(executable, scratch, project, plan.preset, 'Android', `unsigned-${format}`, env);
    await runGodot(executable, ['--headless', '--path', project, '--import'], project, 5 * 60_000, env);
    const smoke = await runGodotSmoke({ directory: project, entry: plan.script, executable, env });
    const unsigned = join(scratch, `unsigned.${format}`);
    const signed = join(scratch, artifactName);
    const install = bundle && presetLog.split(/\r?\n/u).includes('GameBrain needs to install the Android build template.');
    await runGodot(executable, ['--headless', '--path', project, ...(install ? ['--install-android-build-template'] : []),
      '--export-release', plan.preset, unsigned], project, (bundle ? 12 : 5) * 60_000, env);
    if (bundle) {
      const jarsigner = java === 'java' ? 'jarsigner' : join(dirname(java), process.platform === 'win32' ? 'jarsigner.exe' : 'jarsigner');
      await execute(jarsigner, ['-keystore', keyPath, '-storepass:file', passPath, '-signedjar', signed, unsigned, alias], sdkOptions)
        .catch(() => { throw new Error('JDK jarsigner could not sign the App Bundle with the configured keystore and alias.'); });
    } else {
      const aligned = join(scratch, 'aligned.apk');
      await execute(zipalign, ['-P', '16', '4', unsigned, aligned], sdkOptions)
        .catch(() => { throw new Error('Android zipalign could not prepare the unsigned release APK.'); });
      await execute(java, ['-Xmx512m', '-jar', apksignerJar, 'sign', '--ks', keyPath, '--ks-key-alias', alias,
        '--ks-pass', `file:${passPath}`, '--out', signed, aligned], sdkOptions)
        .catch(() => { throw new Error('Android apksigner could not sign with the configured keystore and alias.'); });
      await execute(zipalign, ['-c', '-P', '16', '4', signed], sdkOptions)
        .catch(() => { throw new Error('The signed APK failed the Android ZIP alignment check.'); });
    }
    const { handle, info } = await regularFile(signed);
    let artifact;
    try {
      if (!info.size || info.size > maxAndroidReleaseBytes) throw new Error('Choose an Android release file no larger than 1 GiB for Studio review.');
      artifact = await fingerprintFile(handle, info);
    } finally {
      await handle.close();
    }
    const application = bundle
      ? await inspectAndroidReleaseBundle(signed, join(scratch, 'manifest.xml'), { bundletool, java }, expected)
      : await inspectAndroidReleaseApk(signed, { java, aapt2, apksignerJar }, expected);
    const receipt = { engine: 'godot', version: smoke.version, preset: plan.preset, sourceSha256: sourceFilesDigest(files),
      smoke: { resource: smoke.resource, passed: true }, application, [artifactKey]: { file: artifactName, ...artifact } };
    const receiptFile = join(scratch, receiptName);
    await writeFile(receiptFile, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
    await mkdir(output, { mode: 0o700 });
    let placedArtifact = false;
    try {
      await rename(signed, join(output, artifactName));
      placedArtifact = true;
      await rename(receiptFile, join(output, receiptName));
    } catch (error) {
      if (placedArtifact) await rm(join(output, artifactName), { force: true });
      await rmdir(output);
      throw error;
    }
    return receipt;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const format = args[0] === '--aab' ? 'aab' : 'apk';
  if (format === 'aab') args.shift();
  const [directory, outputDirectory, applicationId, certificateSha256, preset] = args;
  const env = process.env;
  try {
    if (!directory || !outputDirectory || !applicationId || !certificateSha256) {
      throw new Error('Usage: npm run build:godot-android-release -- [--aab] <project> <new-output-directory> <application-id> <certificate-sha256> [preset]');
    }
    const receipt = await buildGodotAndroidRelease({ directory, outputDirectory, applicationId, certificateSha256, format, preset,
      tools: { java: env.GAMEBRAIN_ANDROID_JAVA, aapt2: env.GAMEBRAIN_ANDROID_AAPT2,
        apksignerJar: env.GAMEBRAIN_ANDROID_APKSIGNER_JAR, zipalign: env.GAMEBRAIN_ANDROID_ZIPALIGN, bundletool: env.GAMEBRAIN_BUNDLETOOL_JAR },
      signing: { keystore: env.GAMEBRAIN_ANDROID_RELEASE_KEYSTORE, alias: env.GAMEBRAIN_ANDROID_RELEASE_ALIAS,
        passwordFile: env.GAMEBRAIN_ANDROID_RELEASE_PASSWORD_FILE } });
    console.log(JSON.stringify(receipt, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
