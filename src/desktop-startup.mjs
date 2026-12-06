import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual, promisify, stripVTControlCharacters } from 'node:util';
import { verifyEditorReport } from './editor-tests.mjs';
import { godotDesktopBootArguments, godotDesktopHasError, inspectDesktopLauncher } from './godot-release.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { fileParts, portableBuildPlatforms, portableRuntimeCommand, resolvePortableRuntime, restorePortableLinks, verifyPortableResult } from './portable-engine.mjs';
import { isManagedGodotDesktop, verifyManagedGodotDesktop } from './revision-build-evidence.mjs';
import { nativeArtifactLimits, stageWorkspace } from './staged-workspace.mjs';
import { readChunks, regularFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';

const runFile = promisify(execFile);
const maxLogBytes = 4 * 1024 * 1024;
const timeout = 30_000;
export const desktopStartupPlatform = { win32: 'windows', linux: 'linux', darwin: 'macos' }[process.platform];
export const desktopStartupSpecialist = { id: 'gamebrain-desktop-qa', name: 'Local desktop startup tester', actions: ['test'] };
export const desktopStartupMarkerLimit = 240;

export const canRunDesktopStartup = scope => scope?.agents.includes(desktopStartupSpecialist.id) && scope.actions.includes('test');

export function desktopStartupMarker(value) {
  const marker = required(value, 'Expected startup log line', desktopStartupMarkerLimit);
  if (/[\u0000-\u001f\u007f]/u.test(marker)) throw new StudioError('Enter one expected startup log line.');
  return marker;
}

export function canCheckDesktopRecipe({ portable, godotPackage }, platform) {
  if (!portableBuildPlatforms.includes(platform)) return false;
  if (godotPackage) return godotPackage.platform === platform && Boolean(godotPackage.expectedVersion && godotPackage.sourceSha256);
  return Boolean(portable?.platform === platform && !portable.webExport && portable.commands?.build?.length &&
    (portable.desktopLauncher || portable.runtimeStartup || portable.unityDesktop || portable.unrealDesktop));
}

export const portableStartupProfile = portable => portable.unrealDesktop ? 'unreal' : portable.unityDesktop ? 'unity'
  : portable.godotDesktop ? 'godot' : portable.runtimeStartup ? 'registered-runtime' : 'portable';

export function runtimeStartupIdentity(target) {
  const runtime = target.runtimeStartup;
  return runtime && { tool: runtime.tool, sha256: runtime.sha256 };
}

export function desktopRecipeStartupAssignment(scope, input, studioPlatform) {
  const { networkBuild, portable, godotPackage } = input;
  const agentId = networkBuild?.agentId ?? desktopStartupSpecialist.id;
  const platform = networkBuild ? portable?.platform : studioPlatform;
  if (!scope?.agents.includes(agentId) || !scope.actions.includes('test') ||
      !canCheckDesktopRecipe(input, platform)) return null;
  const profile = godotPackage ? 'godot' : portableStartupProfile(portable);
  return { agentId, target: { platform, profile, ...(portable?.godotDesktop && { architecture: portable.godotDesktop.architecture }),
    ...(portable?.runtimeStartup && { runtimeStartup: portable.runtimeStartup }) } };
}

export function desktopStartupTarget(evidence, platform, nativeArchitecture) {
  if (!portableBuildPlatforms.includes(platform) || evidence?.platform !== platform) return null;
  if (isManagedGodotDesktop(evidence)) {
    return { path: evidence.executable, architecture: evidence.architecture, profile: 'godot' };
  }
  if (evidence.kind !== 'portable-engine' || evidence.action !== 'build') return null;
  const runtime = evidence.runtimeStartup;
  if (runtime) {
    if (evidence.desktopLauncher || evidence.unityDesktop || evidence.unrealDesktop ||
        typeof runtime.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(runtime.sha256)) return null;
    try {
      const command = portableRuntimeCommand(runtime);
      if (!evidence.artifacts?.some(file => file.path === command.entry && file.bytes > 0 && file.symbolicLink === undefined)) return null;
      return { path: command.entry, profile: 'registered-runtime', runtimeStartup: { ...command, sha256: runtime.sha256 } };
    } catch (error) {
      if (error instanceof StudioError) return null;
      throw error;
    }
  }
  const unreal = evidence.unrealDesktop;
  const unity = evidence.unityDesktop;
  const profile = portableStartupProfile(evidence);
  const path = unreal ? evidence.desktopLauncher?.binary : unity?.launcher ?? evidence.desktopLauncher?.path;
  const architecture = unity?.architecture ?? evidence.desktopLauncher?.architecture;
  if (evidence.godotDesktop && nativeArchitecture && architecture !== nativeArchitecture &&
      !(platform === 'macos' && architecture === 'universal' && ['x64', 'arm64'].includes(nativeArchitecture))) return null;
  const file = evidence.artifacts?.find(item => item.path === path);
  if (!file?.bytes || file.symbolicLink !== undefined || !architecture || (platform !== 'windows' && !file.executable) ||
      (platform === 'windows' && !path.toLowerCase().endsWith('.exe'))) return null;
  return { path, architecture, profile };
}

function profileArguments(profile, log, evidence) {
  if (profile === 'godot') return godotDesktopBootArguments(log, (evidence.godotDesktop?.boot ?? evidence.boot)?.xrMode === 'off');
  if (profile === 'unity') return ['-batchmode', '-nographics', '-logFile', log, '--gamebrain-startup-check'];
  if (profile === 'unreal') return ['-nullrhi', '-nosound', '-unattended', '-stdout', `-abslog=${log}`, '-GameBrainStartupCheck'];
  return ['--gamebrain-startup-check'];
}

export async function verifyDesktopStartupPackage(run, evidence = run.evidence, directory = run.output_directory) {
  if (evidence.kind === 'portable-engine') return verifyPortableResult({ ...run, output_directory: directory }, evidence);
  return verifyManagedGodotDesktop(run, evidence, directory);
}

function isolatedEnvironment(profile) {
  const env = {};
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'SystemDrive', 'LANG', 'LC_ALL']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return { ...env, APPDATA: profile, LOCALAPPDATA: profile, XDG_CONFIG_HOME: profile, XDG_CACHE_HOME: profile,
    ...(process.platform === 'darwin' && { HOME: profile, CFFIXED_USER_HOME: profile }),
    XDG_DATA_HOME: profile, XDG_STATE_HOME: profile, TMPDIR: profile, TEMP: profile, TMP: profile };
}

async function launchPlayer(file, args, { cwd, env, timeoutMs }) {
  const posix = process.platform !== 'win32';
  const child = spawn(file, args, { cwd, env, detached: posix, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const stdout = [];
  const stderr = [];
  let bytes = 0;
  let reason;
  let stopping;
  const stop = (cause) => {
    reason ??= cause;
    if (stopping || child.exitCode !== null || child.signalCode !== null || !child.pid) return;
    stopping = (async () => {
      if (posix) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
      } else {
        const system = env.SystemRoot ?? env.WINDIR;
        try {
          if (system && isAbsolute(system)) await runFile(join(system, 'System32', 'taskkill.exe'),
            ['/PID', String(child.pid), '/T', '/F'], { timeout: 5000, windowsHide: true, env });
        } finally {
          if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        }
      }
    })().catch(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  };
  const capture = chunks => chunk => {
    bytes += chunk.length;
    if (bytes > maxLogBytes) stop('output limit reached');
    else chunks.push(chunk);
  };
  child.stdout.on('data', capture(stdout));
  child.stderr.on('data', capture(stderr));
  const closed = new Promise(resolve => child.once('close', resolve));
  const timer = setTimeout(() => stop('startup timed out'), timeoutMs);
  try {
    const result = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code, signal) => resolve({ code, signal }));
    });
    if (posix && child.pid) {
      try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    }
    await Promise.race([closed, delay(250, undefined, { ref: false })]);
    await stopping;
    const consoleText = [stdout, stderr].map(chunks => Buffer.concat(chunks).toString('utf8')).filter(Boolean).join('\n');
    return { ...result, reason, consoleText };
  } finally {
    clearTimeout(timer);
    child.stdout.destroy();
    child.stderr.destroy();
  }
}

async function playerLog(path) {
  let file;
  try {
    file = await regularFile(path);
    if (file.info.size > maxLogBytes) return { text: '', reason: 'output limit reached' };
    const chunks = [];
    for await (const bytes of readChunks(file.handle, 0, file.info.size - 1)) chunks.push(bytes);
    return { text: Buffer.concat(chunks).toString('utf8') };
  } catch (error) {
    if (error.code === 'ENOENT') return { text: '' };
    throw error;
  } finally {
    await file?.handle.close();
  }
}

function sawMarker(text, marker, profile) {
  return text.split(/\r?\n/u).some(line => {
    if (line === marker) return true;
    if (profile !== 'unreal') return false;
    const payload = /^(?:\[[^\]\r\n]+\]\s*)*Log\w+:\s*(?:(?:Display|Log|Verbose|VeryVerbose|Warning|Error):\s*)?(.*)$/u.exec(line)?.[1];
    return payload === marker;
  });
}

export function prepareDesktopStartup({ run, evidence, revisionId, expectedLog, platform }) {
  const target = desktopStartupTarget(evidence, platform ?? desktopStartupPlatform, platform === undefined ? process.arch : undefined);
  if (!target || !run.output_directory) throw new StudioError('Choose a verified desktop package with a startup target for this host.', 409);
  const marker = desktopStartupMarker(expectedLog);
  return { run: { id: run.id, output_directory: run.output_directory, evidence: run.evidence ?? evidence,
    ...(run.manifest_hash && { manifest_hash: run.manifest_hash }) }, revisionId, marker, target,
    packageSha256: createHash('sha256').update(JSON.stringify(evidence.artifacts)).digest('hex') };
}

export async function draftDesktopStartup(options) {
  const plan = prepareDesktopStartup(options);
  await verifyDesktopStartupPackage(options.run, options.evidence);
  return plan;
}

export function createDesktopStartupRunner({ jobs, studioState, tools = new Map(), execute = launchPlayer, timeoutMs = timeout, clock } = {}) {
  if (!desktopStartupPlatform) return undefined;
  return { ...createLocalWorker({ jobs, clock, async perform(job) {
    const plan = job.input.desktopStartup;
    if (job.action !== 'test' || !plan) throw new Error('Run an approved desktop startup check.');
    if (!plan.run) throw new Error('The preceding desktop build has no verified startup target for this host.');
    const { run, revisionId, marker, target, packageSha256, editorReports = [] } = plan;
    const { evidence } = run;
    if (!isDeepStrictEqual(target, desktopStartupTarget(evidence, desktopStartupPlatform, process.arch))) {
      throw new Error('The reviewed startup target does not match this host.');
    }
    for (const entry of editorReports) await verifyEditorReport(entry.reportDirectory, entry.report);
    await verifyDesktopStartupPackage(run);
    const state = await realpath(studioState);
    const work = join(state, 'desktop-startup-work');
    await mkdir(work, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(await realpath(work), 'startup-'));
    try {
      const staged = join(scratch, 'package');
      await stageWorkspace(await realpath(run.output_directory), staged, state, () => false, nativeArtifactLimits);
      await verifyDesktopStartupPackage(run, evidence, staged);
      if (evidence.platform !== 'windows' && evidence.networkBuild?.storagePlatform === 'win32') {
        for (const file of evidence.artifacts.filter(file => file.executable)) {
          await chmod(join(staged, ...fileParts(file.path)), 0o700);
        }
      }
      if (evidence.kind === 'portable-engine') await restorePortableLinks(staged, evidence);
      const player = join(staged, ...fileParts(target.path));
      const registered = target.runtimeStartup;
      if (!registered && await inspectDesktopLauncher(evidence.platform, player) !== target.architecture) {
        throw new Error('The staged player architecture changed.');
      }
      const log = join(scratch, 'player.log');
      const profile = join(scratch, 'profile');
      await mkdir(profile, { mode: 0o700 });
      const cwd = target.profile === 'unreal' ? dirname(join(staged, ...fileParts(evidence.desktopLauncher.path))) : dirname(player);
      const executable = registered ? await resolvePortableRuntime(tools, registered) : player;
      const args = registered ? registered.args.map(arg => arg === '{package}' ? player : arg) : profileArguments(target.profile, log, evidence);
      const runtime = await execute(executable, args, {
        cwd, env: isolatedEnvironment(profile), timeoutMs
      });
      for (const entry of editorReports) await verifyEditorReport(entry.reportDirectory, entry.report);
      const fileOutput = await playerLog(log);
      const text = stripVTControlCharacters([fileOutput.text, runtime.consoleText].filter(Boolean).join('\n'));
      const observed = sawMarker(text, marker, target.profile);
      const reason = runtime.reason ?? fileOutput.reason ?? (runtime.code !== 0 ? 'player exited unsuccessfully' :
        target.profile === 'godot' && godotDesktopHasError(text) ? 'Godot reported a runtime error' :
        !observed ? 'expected line was absent' : null);
      const result = { revisionId, buildId: run.id, launcher: target.path, profile: target.profile, packageSha256, marker,
        ...(registered && { runtime: runtimeStartupIdentity(target) }),
        ...(editorReports.length && { editorReportSha256s: editorReports.map(entry => entry.report.sha256) }),
        outcome: reason ? 'failed' : 'passed', observed, exitCode: runtime.code, reason, log: text.trim().slice(-2000) };
      return { status: 'completed', answer: reason ? `Desktop startup check failed. ${reason}.`
        : 'The packaged player reported the expected line and exited cleanly.', data: { desktopStartup: result } };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  } }), platform: desktopStartupPlatform };
}

export function listDesktopStartupChecks(db, projectId, revisionId, evidence) {
  const target = desktopStartupTarget(evidence, evidence?.platform);
  if (!target || !evidence.jobId) return [];
  const packageSha256 = createHash('sha256').update(JSON.stringify(evidence.artifacts)).digest('hex');
  return db.prepare(`SELECT m.id AS mission_id, t.id AS task_id, json_extract(j.result, '$.desktopStartup') AS result
    FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
    JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
    WHERE m.project_id = ? AND j.provider IN ('desktop-startup', 'network-build') AND j.status = 'completed'
      AND json_extract(j.result, '$.desktopStartup.revisionId') = ?
      AND json_extract(j.result, '$.desktopStartup.buildId') = ?
      AND json_extract(j.result, '$.desktopStartup.packageSha256') = ?
      AND json_extract(j.result, '$.desktopStartup.launcher') = ?
      AND json_extract(j.result, '$.desktopStartup.profile') = ?
      AND json_extract(j.result, '$.desktopStartup.runtime.tool') IS ?
      AND json_extract(j.result, '$.desktopStartup.runtime.sha256') IS ?
      AND json_extract(j.result, '$.desktopStartup.marker') = json_extract(j.input, '$.desktopStartup.marker')
      AND json_extract(j.result, '$.desktopStartup.outcome') IN ('passed', 'failed')
      AND (j.provider = 'desktop-startup' OR json_extract(j.result, '$.desktopStartup.worker') = ?)
    ORDER BY j.created_at DESC, j.rowid DESC LIMIT 5`)
    .all(projectId, revisionId, evidence.jobId, packageSha256, target.path, target.profile,
      target.runtimeStartup?.tool ?? null, target.runtimeStartup?.sha256 ?? null, evidence.networkBuild?.worker ?? null)
    .map(row => ({ ...JSON.parse(row.result), missionId: row.mission_id, taskId: row.task_id,
      platform: evidence.platform, architecture: target.architecture }));
}
