import { execFile } from 'node:child_process';
import { lstat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { prepareGodotExport } from './godot-release.mjs';
import { runGodotSmoke } from './godot-smoke.mjs';
import { exportedFiles, releaseManifestName, releaseManifestText } from './release-artifacts.mjs';

const run = promisify(execFile);
const godotError = /^(?:SCRIPT ERROR|ERROR):/mu;
const packageName = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u;
const activityName = /^(?:\.)?[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/u;
export const androidAbis = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'];
const options = { timeout: 15_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true };

export function androidWorkerTools(env = process.env) {
  const { GAMEBRAIN_ANDROID_EMULATOR: serial, GAMEBRAIN_ANDROID_APKSIGNER: apksigner,
    GAMEBRAIN_ANDROID_AAPT2: aapt2, GAMEBRAIN_ANDROID_ADB: adb } = env;
  return process.platform === 'linux' && /^emulator-[0-9]{4,5}$/u.test(serial ?? '') && apksigner && aapt2 && adb
    ? { serial, apksigner, aapt2, adb } : undefined;
}

async function inspectAndroidApk(apk, { aapt2, apksigner }) {
  const [{ stdout: badging }, { stdout: signature }] = await Promise.all([
    run(aapt2, ['dump', 'badging', apk], options),
    run(apksigner, ['verify', '--print-certs', apk], options)
  ]);
  const id = /^package: name='([^']+)'/mu.exec(badging)?.[1];
  const codes = /^native-code:(.*)$/mu.exec(badging)?.[1] ?? '';
  const abis = [...codes.matchAll(/'([^']+)'/gu)].map(match => match[1]);
  const certificates = [...signature.matchAll(/^Signer #[0-9]+ certificate SHA-256 digest: ([a-f0-9]{64})\r?$/gmu)];
  if (!packageName.test(id ?? '') || !abis.length
      || abis.some(abi => !androidAbis.includes(abi)) || certificates.length !== 1 || !/^application-debuggable\r?$/mu.test(badging)) {
    throw new Error('Expected one signed, debuggable Godot APK with an Android package and supported native ABIs.');
  }
  return { id, abis, certificateSha256: certificates[0][1], mode: 'debug' };
}

async function checkEmulator(adb) {
  const emulator = await adb('shell', 'getprop', 'ro.kernel.qemu');
  const booted = await adb('shell', 'getprop', 'sys.boot_completed');
  const api = Number(await adb('shell', 'getprop', 'ro.build.version.sdk'));
  const abi = await adb('shell', 'getprop', 'ro.product.cpu.abi');
  if (emulator !== '1' || booted !== '1' || !Number.isInteger(api) || api < 21 || !androidAbis.includes(abi)) {
    throw new Error('Start the configured Android test emulator and wait for it to finish booting.');
  }
  return { api, abi };
}

const emulatorCommands = tools => async (...args) => (await run(tools.adb, ['-s', tools.serial, ...args], { ...options, timeout: 60_000 })).stdout.trim();

export async function readAndroidEmulator(tools) {
  if (!tools) throw new Error('Configure Android SDK tools and a dedicated emulator on the Linux Godot worker.');
  return { serial: tools.serial, ...await checkEmulator(emulatorCommands(tools)) };
}

function requirePlannedEmulator(expected, serial, device, message) {
  if (expected && (expected.serial !== serial || expected.api !== device.api || expected.abi !== device.abi)) throw new Error(message);
}

async function checkAndroidBoot(adb, apk, application, device, marker, expectedLog, inspectBoot) {
  if (!application.abis.includes(device.abi)) throw new Error(`This APK does not include the emulator ABI ${device.abi}.`);
  const existing = await adb('shell', 'pm', 'list', 'packages', application.id);
  if (existing.split(/\r?\n/u).includes(`package:${application.id}`)) {
    throw new Error('Use a clean test emulator for this APK. GameBrain preserves the existing installation.');
  }
  const install = await adb('install', '--no-streaming', apk);
  if (!/^Success\r?$/mu.test(install)) throw new Error('The emulator did not report a successful APK installation.');
  try {
    const resolved = await adb('shell', 'cmd', 'package', 'resolve-activity', '--brief', '-a', 'android.intent.action.MAIN',
      '-c', 'android.intent.category.LAUNCHER', application.id);
    const [owner, activity] = resolved.split(/\r?\n/u).at(-1).split('/');
    if (owner !== application.id || !activityName.test(activity ?? '')) throw new Error('Android did not resolve a launcher activity for this APK.');
    const launched = await adb('shell', 'am', 'start', '-W', '-n', `${owner}/${activity}`);
    if (!/^Status: ok\r?$/mu.test(launched)) throw new Error('Android did not start the exported launcher activity.');
    const processId = () => adb('shell', 'pidof', '-s', application.id).catch(error => {
      if (error.code === 1 && !error.killed && !error.stderr?.trim()) return '';
      throw error;
    });
    const pid = await processId();
    const identity = { ...device, applicationId: application.id, certificateSha256: application.certificateSha256 };
    if (!/^[1-9][0-9]{0,9}$/u.test(pid)) {
      inspectBoot?.({ text: launched, ready: false, errors: true, device: identity });
      throw new Error('The exported Android app exited before its startup check.');
    }
    let started = false;
    let log = '', ready = false;
    const startupProbes = expectedLog ? 60 : 12;
    for (let attempt = 0; attempt < startupProbes || started; attempt += 1) {
      log = await adb('logcat', '-d', '--pid', pid, '-v', 'raw', 'godot:V', 'AndroidRuntime:E', 'libc:F', '*:S');
      const lines = log.split(/\r?\n/u);
      ready = lines.includes(marker);
      if (godotError.test(log) || /FATAL EXCEPTION|^Fatal signal [0-9]+ /mu.test(log) || await processId() !== pid) {
        inspectBoot?.({ text: log, ready, errors: true, device: identity });
        throw new Error('The exported app reported an error on the emulator.');
      }
      const matches = ready && (!expectedLog || lines.includes(expectedLog));
      if (started && matches) {
        inspectBoot?.({ text: log, ready, errors: false, device: identity });
        return { activity, boot: { ...device, target: 'android-emulator', marker, passed: true } };
      }
      started = matches;
      if (attempt + 1 < startupProbes || started) await setTimeout(500);
    }
    inspectBoot?.({ text: log, ready, errors: false, device: identity });
    throw new Error('The installed app did not log the expected startup marker on the emulator.');
  } finally {
    if (await adb('uninstall', application.id) !== 'Success') throw new Error('The test emulator did not confirm removal of the fixture APK.');
  }
}

export async function buildGodotAndroid({ directory, entry, outputDirectory, readyMarker, preset = 'Android',
  executable = process.env.GAMEBRAIN_GODOT ?? 'godot', tools = androidWorkerTools(), expectedLog, inspectBoot, expectedDevice, plannedEmulator }) {
  if (!tools) throw new Error('Configure Android SDK tools and a dedicated emulator on the Linux Godot worker.');
  const adb = emulatorCommands(tools);
  const device = await checkEmulator(adb);
  const roundtableDeviceError = 'The Android emulator, API or ABI changed after the production roundtable was started.';
  requirePlannedEmulator(plannedEmulator, tools.serial, device, roundtableDeviceError);
  requirePlannedEmulator(expectedDevice, tools.serial, device, 'This Android repair needs the original emulator, Android API and ABI.');
  const { project, output } = await prepareGodotExport({ directory, entry, outputDirectory, readyMarker, preset });
  const smoke = await runGodotSmoke({ directory: project, entry, executable });
  const apk = join(output, 'game.apk');
  const exportError = 'Godot failed to produce the Android debug export. Check the Android preset and SDK paths.';
  // Godot's editor can shut down ADB on exit. Only the emulator checks use the live ADB server.
  const env = { ...process.env, ADB_SERVER_SOCKET: 'tcp:127.0.0.1:0' };
  const exported = await run(executable, ['--headless', '--path', project, '--export-debug', preset, apk], { ...options, env, timeout: 5 * 60_000 })
    .catch(() => { throw new Error(exportError); });
  if ([exported.stdout, exported.stderr].some(log => godotError.test(log)) || !(await lstat(apk)).isFile()) {
    throw new Error(exportError);
  }
  const application = await inspectAndroidApk(apk, tools);
  if (expectedDevice && (expectedDevice.applicationId !== application.id ||
    expectedDevice.certificateSha256 !== application.certificateSha256)) {
    throw new Error('The Android repair package or debug signing certificate changed.');
  }
  if (plannedEmulator) requirePlannedEmulator(plannedEmulator, tools.serial, await checkEmulator(adb), roundtableDeviceError);
  const { boot, activity } = await checkAndroidBoot(adb, apk, application, device, readyMarker, expectedLog, inspectBoot);
  const manifest = {
    engine: smoke.engine, version: smoke.version, platform: 'android', architecture: device.abi, preset,
    smoke: { resource: smoke.resource, passed: true }, boot, application: { ...application, activity },
    executable: 'game.apk', artifacts: await exportedFiles(output)
  };
  await writeFile(join(output, releaseManifestName), releaseManifestText(manifest), { flag: 'wx' });
  return manifest;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [directory, entry, outputDirectory, readyMarker, preset] = process.argv.slice(2);
  try {
    if (!directory || !entry || !outputDirectory || !readyMarker) {
      throw new Error('Usage: npm run build:godot-android -- <project> <smoke.gd> <new-output-directory> <startup-marker> [preset]');
    }
    console.log(JSON.stringify(await buildGodotAndroid({ directory, entry, outputDirectory, readyMarker, preset }), null, 2));
  } catch (error) {
    console.error(String(error.stderr?.trim() || error.message));
    process.exitCode = 1;
  }
}
