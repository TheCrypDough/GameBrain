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
  device.api >= apk.minSdk && (!apk.abis?.length || apk.abis.includes(device.abi));

export function androidStartupTarget(evidence) {
  if (!packageId.test(evidence?.applicationId ?? '')) return null;
  const { applicationId, certificateSha256, minSdk, networkBuild } = evidence;
  const target = { applicationId, certificateSha256, minSdk, ...(networkBuild && { networkBuild }) };
  if (evidence.kind === 'android-apk' && evidence.apk) return { apk: evidence.apk, ...target, abis: evidence.abis };
  if (evidence.kind === 'android-bundle' && evidence.bundle) return { bundle: evidence.bundle, ...target };
  return null;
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

async function tryStartup(adb, installation, applicationId, settle) {
  const format = installation[0] === 'install-multiple' ? 'APK splits' : 'APK';
  let installed;
  try {
    installed = await adb(...installation);
  } catch (error) {
    if (!/INSTALL_(?:PARSE_)?FAILED_[A-Z0-9_]+/u.test(error.stderr ?? '')) throw error;
    return { reason: `Android declined the installation of the ${format}.` };
  }
  if (!/^Success\r?$/mu.test(installed)) return { reason: `Android declined the installation of the ${format}.` };
  const launcher = await resolveLauncher(adb, applicationId);
  if (!launcher) return { reason: `Android could not resolve a launcher activity for the ${format}.` };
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

export function createAndroidStartupRunner({ jobs, studioState, apks, bundles, bundleTest, adbPath, serial, command, settle = () => delay(2000) }) {
  if (!adbPath || !serial) return undefined;
  if ((adbPath !== 'adb' && !isAbsolute(adbPath)) || !androidEmulatorSerial.test(serial)) {
    throw new Error('Configure ADB and an emulator serial such as emulator-5554.');
  }
  const adb = command ?? androidEmulatorCommands({ adb: adbPath, serial });
  const canCheckBundles = Boolean(bundles && bundleTest);
  const work = async prefix => {
    const root = join(await realpath(studioState), 'android-startup-work');
    await mkdir(root, { recursive: true, mode: 0o700 });
    return mkdtemp(join(root, prefix));
  };

  return {
    canCheckBundles,
    async draft(revisionId, evidence) {
      const target = androidStartupTarget(evidence);
      if (!target) throw new StudioError('Choose a saved Android release APK or App Bundle.', 409);
      if (target.bundle && !canCheckBundles) throw new StudioError('Configure bundletool to check Android App Bundles.', 409);
      await (target.bundle ? bundles : apks).verify(evidence);
      const device = await readDevice(adb, serial).catch(error => { throw new StudioError(
        error instanceof StudioError ? error.message : 'Start the configured Android test emulator and wait for it to finish booting.', 409);
      });
      if (!supportsAndroidEmulator(target, device)) {
        throw new StudioError('The reviewed Android package does not target this emulator’s Android API and native ABI.', 409);
      }
      const plan = { revisionId, target, device };
      if (!target.bundle) return plan;
      const scratch = await work('device-');
      try {
        const bundleSpec = await bundleTest.deviceSpec(join(scratch, 'device.json'));
        return { ...plan, bundleSpec };
      } catch (error) {
        throw new StudioError(error.message, 409);
      } finally {
        await rm(scratch, { recursive: true, force: true });
      }
    },
    ...createLocalWorker({ jobs, async perform(job) {
      const plan = job.input.androidStartup;
      if (job.action !== 'test' || !plan) throw new Error('Run an approved Android startup check.');
      const { device, target, revisionId } = plan;
      if (!isDeepStrictEqual(device, await readDevice(adb, serial))) throw new Error('The configured Android emulator changed after approval.');
      const scratch = await work('startup-');
      try {
        let installation, bundleEvidence;
        if (target.bundle) {
          if (!canCheckBundles) throw new Error('Configure bundletool to check Android App Bundles.');
          if (await packages(adb, target.applicationId)) throw new Error('The app is already installed on the test emulator. Existing app data was preserved.');
          const path = join(scratch, 'reviewed.aab');
          await bundles.stage({ kind: 'android-bundle', bundle: target.bundle, networkBuild: target.networkBuild }, path);
          const specPath = join(scratch, 'device.json');
          async function verifySpec(path) {
            if (!isDeepStrictEqual(plan.bundleSpec, await bundleTest.deviceSpec(path))) {
              throw new Error('The bundletool version or emulator specification changed after approval.');
            }
          }
          await verifySpec(specPath);
          const { paths, apkSetSha256, splitCount } = await bundleTest.prepare(scratch, path, specPath);
          await verifySpec(join(scratch, 'install-device.json'));
          installation = ['install-multiple', '--no-streaming', ...paths];
          bundleEvidence = { bundleSha256: target.bundle.sha256, bundleSpec: plan.bundleSpec, apkSetSha256, splitCount };
        } else {
          const path = join(scratch, 'reviewed.apk');
          await apks.stage({ kind: 'android-apk', apk: target.apk, networkBuild: target.networkBuild }, path);
          installation = ['install', '--no-streaming', path];
        }
        if (!isDeepStrictEqual(device, await readDevice(adb, serial))) throw new Error('The configured Android emulator changed before installation.');
        if (await packages(adb, target.applicationId)) throw new Error('The app is already installed on the test emulator. Existing app data was preserved.');
        let check;
        try {
          check = await tryStartup(adb, installation, target.applicationId, settle);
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
          status: 'completed', answer: check.reason ?? (bundleEvidence
            ? 'Android launched APK splits from the reviewed App Bundle and the app process stayed alive during the startup check.'
            : 'Android launched the reviewed APK and the app process stayed alive during the startup check.'),
          data: { androidStartup: { revisionId, ...(bundleEvidence ?? { apkSha256: target.apk.sha256 }), applicationId: target.applicationId,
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
      AND ((json_extract(v.build_evidence, '$.kind') = 'android-apk'
        AND json_extract(j.result, '$.androidStartup.apkSha256') = json_extract(v.build_evidence, '$.apk.sha256'))
        OR (json_extract(v.build_evidence, '$.kind') = 'android-bundle'
        AND json_extract(j.result, '$.androidStartup.bundleSha256') = json_extract(v.build_evidence, '$.bundle.sha256')
        AND j.result -> '$.androidStartup.bundleSpec' = t.input -> '$.androidStartup.bundleSpec'))
      AND json_extract(j.result, '$.androidStartup.applicationId') = json_extract(v.build_evidence, '$.applicationId')
      AND json_extract(j.result, '$.androidStartup.outcome') IN ('passed', 'failed')
      AND j.result -> '$.androidStartup.device' = t.input -> '$.androidStartup.device'
`;

export function listAndroidStartupChecks(db, projectId, revisionId, evidence) {
  if (!androidStartupTarget(evidence)) return [];
  return db.prepare(`SELECT * FROM (${androidStartupReceipts}) WHERE project_id = ? AND revision_id = ?
    ORDER BY updated_at DESC, recent DESC LIMIT 5`).all(projectId, revisionId)
    .map(({ mission_id, task_id, finding_id, result }) => ({ ...JSON.parse(result), missionId: mission_id, taskId: task_id, findingId: finding_id }));
}
