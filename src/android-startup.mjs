import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { androidEmulatorCommands, androidEmulatorSerial, androidLauncher, inspectAndroidEmulator } from './android-emulator.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { StudioError } from './studio-fields.mjs';

export const androidStartupSpecialist = { id: 'gamebrain-android-qa', name: 'Android Startup Specialist', actions: ['test'] };
export const canRunAndroidStartup = scope => scope?.agents.includes(androidStartupSpecialist.id) && scope.actions.includes('test');

const apiFloor = 24;
const packageId = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u;
const launcherCategories = ['android.intent.category.LAUNCHER', 'android.intent.category.LEANBACK_LAUNCHER'];

export const supportsAndroidEmulator = (apk, device) =>
  device.api >= apk.minSdk && (!apk.abis.length || apk.abis.includes(device.abi));

function apkTarget(evidence) {
  if (evidence?.kind !== 'android-apk' || !packageId.test(evidence.applicationId ?? '')) {
    throw new StudioError('Choose a saved Android release APK.', 409);
  }
  return { apk: evidence.apk, applicationId: evidence.applicationId, certificateSha256: evidence.certificateSha256,
    minSdk: evidence.minSdk, abis: evidence.abis };
}

async function readDevice(adb, serial) {
  const device = await inspectAndroidEmulator(adb);
  const fingerprint = await adb('shell', 'getprop', 'ro.build.fingerprint');
  if (device.api < apiFloor || !/^[!-~]{1,240}$/u.test(fingerprint)) {
    throw new StudioError('Use an Android API 24 or newer emulator with a readable system image fingerprint.', 409);
  }
  return { serial, ...device, fingerprint };
}

async function packages(adb, applicationId) {
  const listing = await adb('shell', 'pm', 'list', 'packages', '-u', applicationId);
  const entries = listing.split(/\r?\n/u).filter(Boolean);
  if (entries.some(line => !line.startsWith('package:'))) throw new Error('Android could not enumerate installed packages.');
  return entries.includes('package:' + applicationId);
}

async function resolveLauncher(adb, applicationId) {
  for (const category of launcherCategories) {
    const result = await adb('shell', 'cmd', 'package', 'resolve-activity', '--brief', '-a', 'android.intent.action.MAIN', '-c', category, applicationId);
    const [owner, activity] = result.split(/\r?\n/u).at(-1).split('/');
    if (owner === applicationId && androidLauncher.test(activity ?? '')) return owner + '/' + activity;
  }
  return null;
}

async function runningProcess(adb, applicationId) {
  const result = await adb('shell', 'ps', '-A', '-o', 'PID,NAME');
  if (!/^\s*PID\s+NAME\s*$/mu.test(result)) throw new Error('Android did not return a process list.');
  return result.split(/\r?\n/u).flatMap(line => {
    const [, pid, name] = /^\s*([1-9]\d{0,9})\s+(\S+)$/u.exec(line) ?? [];
    return name === applicationId || name?.startsWith(applicationId + ':') ? [pid] : [];
  });
}

async function tryStartup(adb, apk, applicationId, settle) {
  let installed;
  try {
    installed = await adb('install', '--no-streaming', apk);
  } catch (error) {
    if (!/INSTALL_FAILED_[A-Z0-9_]+/u.test(error.stderr ?? '')) throw error;
    return { reason: 'Android declined the APK installation.' };
  }
  if (!/^Success\r?$/mu.test(installed)) return { reason: 'Android declined the APK installation.' };
  const launcher = await resolveLauncher(adb, applicationId);
  if (!launcher) return { reason: 'Android could not resolve a launcher activity for the APK.' };
  const started = await adb('shell', 'am', 'start', '-W', '-n', launcher);
  if (!/^Status: ok\r?$/mu.test(started)) return { launcher, reason: 'Android did not confirm launcher startup.' };
  const initial = await runningProcess(adb, applicationId);
  if (initial.length) {
    await settle();
    const later = await runningProcess(adb, applicationId);
    if (initial.some(pid => later.includes(pid))) return { launcher };
  }
  return { launcher, reason: 'The app process did not stay alive after startup.' };
}

export function createAndroidStartupRunner({ jobs, studioState, apks, adbPath, serial, command, settle = () => delay(2000) }) {
  if (!adbPath || !serial) return undefined;
  if ((adbPath !== 'adb' && !isAbsolute(adbPath)) || !androidEmulatorSerial.test(serial)) {
    throw new Error('Configure ADB and an emulator serial such as emulator-5554.');
  }
  const adb = command ?? androidEmulatorCommands({ adb: adbPath, serial });

  return {
    async draft(revisionId, evidence) {
      const target = apkTarget(evidence);
      await apks.verify(evidence);
      const device = await readDevice(adb, serial).catch(error => { throw new StudioError(
        error instanceof StudioError ? error.message : 'Start the configured Android test emulator and wait for it to finish booting.', 409);
      });
      if (!supportsAndroidEmulator(target, device)) {
        throw new StudioError('The reviewed APK does not target this emulator’s Android API and native ABI.', 409);
      }
      return { revisionId, target, device };
    },
    ...createLocalWorker({ jobs, async perform(job) {
      const plan = job.input.androidStartup;
      if (job.action !== 'test' || !plan) throw new Error('Run an approved Android startup check.');
      const { device, target, revisionId } = plan;
      if (!isDeepStrictEqual(device, await readDevice(adb, serial))) throw new Error('The configured Android emulator changed after approval.');
      const root = join(await realpath(studioState), 'android-startup-work');
      await mkdir(root, { recursive: true, mode: 0o700 });
      const scratch = await mkdtemp(join(root, 'startup-'));
      try {
        const path = join(scratch, 'reviewed.apk');
        await apks.stage({ kind: 'android-apk', apk: target.apk }, path);
        if (await packages(adb, target.applicationId)) throw new Error('The APK is already installed on the test emulator. Existing app data was preserved.');
        let check;
        try {
          check = await tryStartup(adb, path, target.applicationId, settle);
        } finally {
          if (!isDeepStrictEqual(device, await readDevice(adb, serial))) {
            throw new Error('The test emulator changed during the check. GameBrain could not confirm cleanup.');
          }
          if (await packages(adb, target.applicationId)) {
            if (await adb('uninstall', target.applicationId) !== 'Success' || await packages(adb, target.applicationId)) {
              throw new Error('Android did not confirm removal of the test installation.');
            }
          }
        }
        const outcome = check.reason ? 'failed' : 'passed';
        return {
          status: 'completed', answer: check.reason ?? 'Android launched the reviewed APK and the app process stayed alive during the startup check.',
          data: { androidStartup: { revisionId, apkSha256: target.apk.sha256, applicationId: target.applicationId,
            device, outcome, ...check } }
        };
      } finally {
        await rm(scratch, { recursive: true, force: true });
      }
    } })
  };
}

export const androidStartupReceipts = `
  SELECT j.id, m.project_id, m.id AS mission_id, t.id AS task_id, f.finding_id, v.id AS revision_id,
    j.result -> '$.androidStartup' AS result, j.input -> '$.androidStartup' AS plan,
    json_extract(t.input, '$.androidRetest.baselineId') AS baseline_id, r.updated_at, j.rowid AS recent
    FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
    JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
    JOIN revision v ON v.id = json_extract(t.input, '$.androidStartup.revisionId') AND v.project_id = m.project_id
    LEFT JOIN workbench_mission f ON f.mission_id = m.id
    WHERE j.provider = 'android-startup' AND j.status = 'completed'
      AND json_extract(j.result, '$.androidStartup.revisionId') = v.id
      AND json_extract(j.result, '$.androidStartup.apkSha256') = json_extract(v.build_evidence, '$.apk.sha256')
      AND json_extract(j.result, '$.androidStartup.applicationId') = json_extract(v.build_evidence, '$.applicationId')
      AND json_extract(j.result, '$.androidStartup.outcome') IN ('passed', 'failed')
      AND j.result -> '$.androidStartup.device' = t.input -> '$.androidStartup.device'
`;

export function listAndroidStartupChecks(db, projectId, revisionId, evidence) {
  if (evidence?.kind !== 'android-apk') return [];
  return db.prepare(`SELECT * FROM (${androidStartupReceipts}) WHERE project_id = ? AND revision_id = ?
    ORDER BY updated_at DESC, recent DESC LIMIT 5`).all(projectId, revisionId)
    .map(({ mission_id, task_id, finding_id, result }) => ({ ...JSON.parse(result), missionId: mission_id, taskId: task_id, findingId: finding_id }));
}
