import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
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
import { describeWorkspace, maxStagedBytes, maxStagedEntries, omitBrowserBuildSource, sourceFilesDigest, stageWorkspace } from './staged-workspace.mjs';
import { StudioError } from './studio-fields.mjs';
import { inside, regularFile } from './studio-files.mjs';

const execute = promisify(execFile);
const sdkOptions = { timeout: 60_000, maxBuffer: 1024 * 1024, windowsHide: true };
export { androidReleaseReceiptName } from './godot-android-receipt.mjs';

const omitGodotSource = omitBrowserBuildSource('godot');
const omitAndroidSource = format => (name, parents) => omitGodotSource(name, parents) ||
  (format === 'aab' && (name === '.gradle' || (name === 'build' && parents.at(-1) === 'build')));
const androidSourceLimits = format => ({ bytes: maxStagedBytes, entries: maxStagedEntries, preserveExecutable: format === 'aab' });
const androidPreset = format => format === 'aab' ? 'Google Play Release' : 'Android Release';
export const androidBuildEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !/^(?:GAMEBRAIN_ANDROID_RELEASE_|GODOT_ANDROID_KEYSTORE_)/iu.test(name)));
export const androidReleaseSourceOptions = format => ({ sourceOmit: omitAndroidSource(format), sourceLimits: androidSourceLimits(format) });
const jdkTool = (java, tool) => java === 'java' ? tool : join(dirname(java), tool + (process.platform === 'win32' ? '.exe' : ''));

export function androidReleaseHost(env) {
  return { tools: { java: env.GAMEBRAIN_ANDROID_JAVA, aapt2: env.GAMEBRAIN_ANDROID_AAPT2,
    apksignerJar: env.GAMEBRAIN_ANDROID_APKSIGNER_JAR, zipalign: env.GAMEBRAIN_ANDROID_ZIPALIGN, bundletool: env.GAMEBRAIN_BUNDLETOOL_JAR },
  signing: { keystore: env.GAMEBRAIN_ANDROID_RELEASE_KEYSTORE, alias: env.GAMEBRAIN_ANDROID_RELEASE_ALIAS,
    passwordFile: env.GAMEBRAIN_ANDROID_RELEASE_PASSWORD_FILE } };
}

async function signingFiles(root, signing) {
  const { keystore, alias, passwordFile } = signing ?? {};
  if (!keystore || !passwordFile || !isAbsolute(keystore) || !isAbsolute(passwordFile) || !alias?.trim()) {
    throw new Error('Configure the release keystore, alias and password file on the signing host.');
  }
  const [keyPath, passPath] = await Promise.all([realpath(keystore), realpath(passwordFile)]).catch(() => {
    throw new Error('The release signing files are unavailable on the worker.');
  });
  if ([keyPath, passPath].some(path => path === root || inside(root, path))) {
    throw new Error('Keep the release keystore and password file outside the Godot project.');
  }
  for (const path of [keyPath, passPath]) {
    const { handle } = await regularFile(path);
    await handle.close();
  }
  return { keyPath, passPath, alias };
}

async function verifySigningIdentity(workspace, host, certificateSha256) {
  const { keyPath, passPath, alias } = await signingFiles(workspace, host?.signing);
  const java = host?.tools?.java ?? 'java';
  const { stdout } = await execute(jdkTool(java, 'keytool'),
    ['-exportcert', '-keystore', keyPath, '-storepass:file', passPath, '-alias', alias],
    { ...sdkOptions, encoding: 'buffer' }).catch(() => {
    throw new StudioError('The worker could not read the configured signing certificate.', 409);
  });
  if (createHash('sha256').update(stdout).digest('hex') !== certificateSha256) {
    throw new StudioError('The worker signing certificate does not match the Android release profile.', 409);
  }
}

export async function draftMappedAndroidRelease(workspace, studioState, profile, godot, host, sharedSource) {
  const { format = 'apk', preset = androidPreset(format), applicationId, certificateSha256 } = profile;
  const identity = (format === 'aab' ? expectedAndroidBundleIdentity : expectedAndroidApkIdentity)(applicationId, certificateSha256);
  await verifySigningIdentity(workspace, host, identity.certificateSha256);
  const plan = await readGodotExportPlan(workspace, preset);
  const scratch = await mkdtemp(join(studioState, 'godot-android-preset-'));
  try {
    const env = androidBuildEnv();
    const args = ['--version'];
    const version = (await runGodot(godot.path, args, scratch, 30_000, env)).trim();
    if (!/^4\.\d+\./u.test(version)) throw new StudioError('Use an installed Godot 4 editor.', 409);
    await checkGodotExportPreset(godot.path, scratch, workspace, preset, 'Android', 'unsigned-' + format, env);
    const inputs = await describeWorkspace(workspace, studioState, omitAndroidSource(format), androidSourceLimits(format), sharedSource);
    return { engine: 'godot', version, platform: 'android', configSha256: plan.settingsHash, inputs, inputPaths: [],
      selectedTools: { godot }, probe: { tool: 'godot', args, line: version },
      commands: { build: [{ tool: 'godot', args: ['--headless', '--import'] },
        { tool: 'godot', args: ['--headless', '--script', plan.script] },
        { tool: 'godot', args: ['--headless', '--export-release', plan.preset, 'unsigned.' + format] }] },
      godotAndroid: { format, ...identity, preset: plan.preset, presetHash: plan.presetHash, script: plan.script } };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function buildGodotAndroidRelease({ directory, outputDirectory, applicationId, certificateSha256, format = 'apk',
  preset = androidPreset(format), executable = process.env.GAMEBRAIN_GODOT ?? 'godot', tools, signing, approved }) {
  if (format !== 'apk' && format !== 'aab') throw new Error('Choose an APK or Android App Bundle.');
  const bundle = format === 'aab';
  const expected = (bundle ? expectedAndroidBundleIdentity : expectedAndroidApkIdentity)(applicationId, certificateSha256);
  const { java = 'java', aapt2, apksignerJar, zipalign, bundletool } = tools ?? {};
  const requiredTools = bundle ? [bundletool] : [aapt2, apksignerJar, zipalign];
  if (!requiredTools.every(value => value && isAbsolute(value)) ||
      (java !== 'java' && !isAbsolute(java))) throw new Error('Configure absolute Android Build Tools paths and a JDK.');
  const root = await realpath(directory);
  const outputPath = resolve(outputDirectory);
  const parent = await realpath(dirname(outputPath));
  const output = join(parent, basename(outputPath));
  if (output === root || inside(root, output)) throw new Error('Choose a new output directory outside the Godot project.');
  const existing = await lstat(output).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) throw new Error('Choose a new output directory for the signed release.');

  const { keyPath, passPath, alias } = await signingFiles(root, signing);
  const env = androidBuildEnv();
  env.ADB_SERVER_SOCKET = 'tcp:127.0.0.1:0';
  const artifactName = `game.${format}`;
  const artifactKey = bundle ? 'bundle' : 'apk';
  const receiptName = bundle ? androidBundleReceiptName : androidReleaseReceiptName;
  const scratch = await mkdtemp(join(parent, '.gamebrain-android-release-'));
  try {
    const project = join(scratch, 'project');
    const files = await stageWorkspace(root, project, null, omitAndroidSource(format), androidSourceLimits(format));
    const sourceSha256 = sourceFilesDigest(files);
    const plan = await readGodotExportPlan(project, preset);
    if (approved && (sourceSha256 !== approved.inputs.sha256 || files.length !== approved.inputs.count ||
        plan.settingsHash !== approved.configSha256 || plan.presetHash !== approved.godotAndroid.presetHash ||
        plan.script !== approved.godotAndroid.script)) {
      throw new StudioError('The Godot Android project or preset changed after review. Draft a new build.', 409);
    }
    const presetLog = await checkGodotExportPreset(executable, scratch, project, plan.preset, 'Android', `unsigned-${format}`, env);
    await runGodot(executable, ['--headless', '--path', project, '--import'], project, 5 * 60_000, env);
    const smoke = await runGodotSmoke({ directory: project, entry: plan.script, executable, env });
    if (approved && smoke.version !== approved.version) throw new StudioError('The Godot editor version changed after review.', 409);
    const unsigned = join(scratch, `unsigned.${format}`);
    const signed = join(scratch, artifactName);
    const install = bundle && presetLog.split(/\r?\n/u).includes('GameBrain needs to install the Android build template.');
    await runGodot(executable, ['--headless', '--path', project, ...(install ? ['--install-android-build-template'] : []),
      '--export-release', plan.preset, unsigned], project, (bundle ? 12 : 5) * 60_000, env);
    if (bundle) {
      const jarsigner = jdkTool(java, 'jarsigner');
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
    const receipt = { engine: 'godot', version: smoke.version, preset: plan.preset, sourceSha256,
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
      ...androidReleaseHost(env) });
    console.log(JSON.stringify(receipt, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
