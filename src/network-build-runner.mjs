import { createHash } from 'node:crypto';
import { unrealBuildIdentity } from './unreal-desktop.mjs';
import { createWriteStream } from 'node:fs';
import { chmod, lstat, mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import { buildDigest, buildDigestPattern, buildTaskPattern, BuildNetworkUnavailable, createBuildClient, networkPipelineActions,
  validateMappedGodotCandidate } from './build-network.mjs';
import { desktopStartupMarker, desktopStartupTarget, runtimeStartupIdentity } from './desktop-startup.mjs';
import { checkMappedAndroidReceipt, isMappedAndroidProfile } from './godot-android-receipt.mjs';
import { checkGodotIOSReceipt } from './godot-ios.mjs';
import { godotMacAppBundle } from './godot-release.mjs';
import { checkIOSArchiveReceipt, checkIOSSimulatorReceipt, iosBundleId, isIOSArchivePlan, verifyIOSArchivePackage,
  validIOSSimulatorTests, verifyIOSSimulatorPackage } from './ios-simulator.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { macOSAppBundlePath } from './macos-launcher.mjs';
import { artifactLimit, fileLimit, fileParts, godotWorkerLaunchers, portableBuildPlatforms, verifyMappedGodotDesktopPackage,
  verifyPortableLinks, verifyPortableResult } from './portable-engine.mjs';
import { StudioError } from './studio-fields.mjs';
import { assertPortablePaths } from './studio-files.mjs';
import { unityDesktopTargets } from './unity-desktop.mjs';

const states = new Set(['queued', 'running', 'completed', 'failed', 'interrupted']);
const platforms = new Set(portableBuildPlatforms);

function reviewedGodotLauncher(plan, desktop) {
  if (plan.platform !== 'macos') return !desktop.macOS && Boolean(godotWorkerLaunchers[plan.platform]) &&
    plan.desktopLauncher === godotWorkerLaunchers[plan.platform] && ['x64', 'arm64'].includes(desktop.architecture);
  const mac = desktop.macOS;
  return mac?.appBundle === godotMacAppBundle && typeof mac.launcher === 'string' && plan.desktopLauncher === mac.launcher && macOSAppBundlePath(mac.launcher) === mac.appBundle &&
    mac.architecture === desktop.architecture && ['x64', 'arm64', 'universal'].includes(mac.architecture) &&
    iosBundleId.test(mac.bundleId ?? '') && buildDigestPattern.test(mac.template?.sha256 ?? '');
}

function reviewedEditorTest(plan, recipe) {
  if (!recipe || !['windows', 'linux'].includes(plan.platform) || !buildDigestPattern.test(recipe.settingsSha256 ?? '') ||
      plan.version !== recipe.version || typeof recipe.suite !== 'string' || recipe.editorChannel !== plan.unrealDesktop?.editorChannel) return false;
  if (recipe.engine === 'unity') return plan.engine === 'Unity' && plan.unityDesktop === true && !plan.unrealDesktop &&
    recipe.editor === plan.selectedTools?.unity?.path && ['EditMode', 'PlayMode'].includes(recipe.mode) &&
    /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*$/u.test(recipe.suite);
  return recipe.engine === 'unreal' && plan.engine === 'Unreal' && !plan.unityDesktop && plan.unrealDesktop &&
    recipe.editor === plan.selectedTools?.['unreal-editor']?.path && recipe.mode === 'Editor automation' &&
    /^[A-Za-z0-9_][A-Za-z0-9_ .-]*$/u.test(recipe.suite) && recipe.descriptor === plan.unrealDesktop.project &&
    buildDigestPattern.test(recipe.versionSha256 ?? '') && recipe.versionSha256 === plan.unrealDesktop.versionSha256;
}

function checkPlan(plan, actions, fingerprint) {
  const commands = plan?.commands;
  const godot = plan?.godotWeb;
  const desktop = plan?.godotDesktop;
  const godotIOS = plan?.godotIOS;
  const android = plan?.godotAndroid;
  const simulator = plan?.iosSimulator;
  const archive = plan?.iosArchive;
  const ios = simulator ?? archive;
  const runtime = plan?.runtimeStartup;
  const editorTest = plan?.editorTest;
  const godotSourceTest = Boolean(godot || desktop || godotIOS || android);
  if (!(platforms.has(plan?.platform) || (plan?.platform === 'ios' && ios) || (plan?.platform === 'android' && android)) ||
    typeof plan.engine !== 'string' || typeof plan.version !== 'string' ||
    (plan.unrealDesktop?.editorChannel !== undefined && !['stable', 'preview'].includes(plan.unrealDesktop.editorChannel)) ||
    !buildDigestPattern.test(plan.inputs?.sha256 ?? '') || !Array.isArray(plan.inputPaths) ||
    !commands || !isDeepStrictEqual(Object.keys(commands), actions) ||
    !actions.every(action => Array.isArray(commands[action]) &&
      (action === 'test' && editorTest ? !commands[action].length : commands[action].length)) ||
    ![plan.probe, ...actions.flatMap(action => commands[action])].filter(Boolean).every(command =>
      Array.isArray(command?.args) && typeof plan.selectedTools?.[command.tool]?.path === 'string') ||
    (editorTest && (!actions.includes('test') || !reviewedEditorTest(plan, editorTest))) ||
    (actions.includes('test') && !editorTest && (!plan.probe?.line || (godotSourceTest ? commands.test.length !== 2 || plan.probe.tool !== 'godot' ||
      commands.test.some(command => command.tool !== 'godot' || command.line !== undefined) : !commands.test.at(-1)?.line) ||
      plan.unityDesktop || plan.unrealDesktop)) ||
    (plan.webExport !== undefined && (plan.webExport !== true || plan.desktopLauncher || runtime || plan.unityDesktop || plan.unrealDesktop)) ||
    (runtime && (!actions.includes('build') || plan.desktopLauncher ||
      plan.unityDesktop || plan.unrealDesktop || typeof plan.selectedTools?.[runtime.tool]?.path !== 'string' ||
      !buildDigestPattern.test(runtime.sha256 ?? ''))) ||
    (godot && (plan.engine !== 'godot' || !plan.webExport ||
      typeof godot.script !== 'string' || typeof godot.preset !== 'string' || !buildDigestPattern.test(godot.presetHash ?? '') ||
      godot.sourceSha256 !== plan.inputs.sha256 || godot.sourceFiles !== plan.inputs.count || godot.expectedVersion !== plan.version)) ||
    (desktop && (plan.engine !== 'godot' || plan.webExport || runtime || plan.unityDesktop || plan.unrealDesktop ||
      desktop.platform !== plan.platform || !reviewedGodotLauncher(plan, desktop) ||
      typeof desktop.script !== 'string' || typeof desktop.preset !== 'string' || !buildDigestPattern.test(desktop.presetHash ?? '') ||
      typeof desktop.startupMarker !== 'string' || desktop.expectedLog !== desktop.startupMarker ||
      (desktop.headlessXrOff !== undefined && desktop.headlessXrOff !== true) ||
      desktop.sourceSha256 !== plan.inputs.sha256 || desktop.sourceFiles !== plan.inputs.count || desktop.expectedVersion !== plan.version ||
      (plan.inputs.contentSha256 !== undefined && plan.inputs.contentSha256 !== plan.inputs.sha256))) ||
    (godotIOS && (!archive || plan.probe?.line !== plan.version || typeof godotIOS.preset !== 'string' || typeof godotIOS.script !== 'string' ||
      !buildDigestPattern.test(godotIOS.presetHash ?? '') || !buildDigestPattern.test(godotIOS.template?.sha256 ?? ''))) ||
    (android && (!isMappedAndroidProfile(android) || plan.engine !== 'godot' || plan.platform !== 'android' ||
      ios || godot || desktop || runtime || plan.webExport || plan.desktopLauncher || plan.unrealDesktop || plan.unityDesktop ||
      plan.probe?.line !== plan.version || typeof android.preset !== 'string' || typeof android.script !== 'string' ||
      !buildDigestPattern.test(android.presetHash ?? '') || !buildDigestPattern.test(plan.configSha256 ?? ''))) ||
    (ios && (plan.platform !== 'ios' || plan.engine !== (godotIOS ? 'godot' : 'Xcode') || (!godotIOS && actions.join() !== 'build') || godot || desktop || runtime || plan.webExport ||
      plan.desktopLauncher || plan.unrealDesktop || plan.unityDesktop || (!godotIOS && ios.version !== plan.version) ||
      !iosBundleId.test(ios.bundleId ?? '') || typeof ios.app !== 'string' || typeof ios.sdk !== 'string' ||
      (archive && (simulator || !isIOSArchivePlan(archive))) || (simulator && (!['arm64', 'x64'].includes(simulator.architecture) ||
        typeof simulator.runtime?.id !== 'string' || typeof simulator.device?.id !== 'string' ||
        (simulator.simulatorTests !== undefined && !validIOSSimulatorTests(simulator.simulatorTests)))))) ||
    !buildDigestPattern.test(fingerprint ?? '') || fingerprint !== buildDigest(plan)) {
    throw new StudioError('The worker did not provide a valid build plan.', 409);
  }
}

function checkBrowserEvidence(evidence, plan, candidate) {
  const provenance = evidence?.provenance;
  const { sha256, count } = plan.inputs;
  if (evidence?.kind !== 'portable-web' || provenance?.tool !== 'portable' ||
      !buildDigestPattern.test(provenance.sourceSha256) || provenance.sourceFiles !== count ||
      ['platform', 'engine', 'version', 'configSha256'].some(key => provenance[key] !== plan[key])) {
    throw new StudioError('The worker browser export differs from the approved build plan.', 409);
  }
  const staged = provenance.stagedChange;
  if (candidate) {
    const { change, missionId, taskId } = candidate;
    if (provenance.baselineSourceSha256 !== sha256 || provenance.sourceSha256 === sha256 ||
        staged?.missionId !== missionId || staged.taskId !== taskId || !isDeepStrictEqual(staged.original, change.file) ||
        staged.file?.path !== change.file.path || staged.file.sha256 !== change.resultHash || staged.file.bytes !== change.resultBytes) {
      throw new StudioError('The mapped worker did not return evidence of the approved staged replacement.', 409);
    }
  } else if (provenance.sourceSha256 !== sha256 || staged !== undefined) {
    throw new StudioError('The worker exported source other than the approved snapshot.', 409);
  }
  const godot = plan.godotWeb;
  if (godot && (!isDeepStrictEqual(provenance.godotWeb, { preset: godot.preset, presetSha256: godot.presetHash,
    smoke: 'res://' + posix.normalize(godot.script.replaceAll('\\', '/')) }) || !Array.isArray(evidence.artifacts) ||
    !['index.html', 'index.js', 'index.wasm', 'index.pck'].every(path => evidence.artifacts.some(file => file?.path === path && file.bytes > 0)))) {
    throw new StudioError('The mapped Godot export differs from its reviewed preset or is missing required files.', 409);
  }
  return provenance;
}

function checkEvidence(evidence, plan) {
  if (evidence?.kind !== 'portable-engine' || evidence.action !== 'build' || !Array.isArray(evidence.artifacts) ||
      !evidence.artifacts.length || evidence.artifacts.length > fileLimit ||
      ['platform', 'engine', 'version', 'configSha256', 'inputs'].some(key => !isDeepStrictEqual(evidence[key], plan[key]))) {
    throw new StudioError('The worker result differs from the approved build plan.', 409);
  }
  const unreal = plan.unrealDesktop && unrealBuildIdentity(plan.unrealDesktop);
  const unity = plan.unityDesktop ? { launcher: unityDesktopTargets[plan.platform]?.launcher, architecture: 'x64' } : undefined;
  if (!isDeepStrictEqual(evidence.unityDesktop, unity) || !isDeepStrictEqual(evidence.unrealDesktop, unreal) ||
      !isDeepStrictEqual(evidence.runtimeStartup, plan.runtimeStartup) ||
      (plan.runtimeStartup && !desktopStartupTarget(evidence, plan.platform)) ||
      Boolean(evidence.desktopLauncher) !== Boolean(plan.desktopLauncher || unreal) ||
      (plan.desktopLauncher && evidence.desktopLauncher?.path !== plan.desktopLauncher)) {
    throw new StudioError('The worker launcher differs from its approved build plan.', 409);
  }
  const appBundle = evidence.desktopLauncher?.appBundle;
  if (appBundle !== undefined && (plan.platform !== 'macos' || appBundle !== macOSAppBundlePath(plan.desktopLauncher) ||
      !evidence.artifacts.some(file => file?.path === appBundle + '/Contents/Info.plist' && file.bytes && file.symbolicLink === undefined))) {
    throw new StudioError('The worker returned an invalid macOS launch bundle.', 409);
  }
  const desktop = plan.godotDesktop;
  const receipt = evidence.godotDesktop;
  const mac = desktop?.macOS;
  const reviewedMac = mac && { appBundle: mac.appBundle, bundleId: mac.bundleId, templateSha256: mac.template.sha256, signing: 'ad-hoc' };
  if (Boolean(desktop) !== Boolean(receipt) || (desktop && (
      evidence.desktopLauncher.architecture !== desktop.architecture || !desktopStartupTarget(evidence, plan.platform) ||
      !isDeepStrictEqual(receipt.macOS, reviewedMac) || (mac && appBundle !== mac.appBundle) ||
      receipt.preset !== desktop.preset || receipt.presetSha256 !== desktop.presetHash ||
      receipt.smoke !== 'res://' + posix.normalize(desktop.script.replaceAll('\\', '/')) ||
      receipt.boot?.passed !== true || receipt.boot.headless !== true || receipt.boot.marker !== desktop.startupMarker ||
      receipt.boot.xrMode !== (desktop.headlessXrOff ? 'off' : undefined)))) {
    throw new StudioError('The mapped Godot startup evidence differs from the approved build plan.', 409);
  }
  if (Boolean(evidence.iosSimulator) !== Boolean(plan.iosSimulator) || Boolean(evidence.iosArchive) !== Boolean(plan.iosArchive)) {
    throw new StudioError('The worker did not return the approved iOS build evidence.', 409);
  }
  let bytes = 0;
  for (const file of evidence.artifacts) {
    if (typeof file?.path !== 'string' || fileParts(file.path).join('/') !== file.path ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 0 || typeof file.executable !== 'boolean' ||
        typeof file.sha256 !== 'string' || !buildDigestPattern.test(file.sha256)) {
      throw new StudioError('The worker returned invalid package evidence.', 409);
    }
    bytes += file.bytes;
    if (bytes > artifactLimit) throw new StudioError('The worker package exceeds the size limit.', 409);
  }
  if (!bytes || new Set(evidence.artifacts.map(file => file.path)).size !== evidence.artifacts.length) {
    throw new StudioError('The worker package has missing or conflicting file evidence.', 409);
  }
  assertPortablePaths(evidence.artifacts);
  verifyPortableLinks(evidence.artifacts, plan.platform);
  if (Boolean(evidence.godotAndroid) !== Boolean(plan.godotAndroid)) {
    throw new StudioError('The worker did not return the approved Android build evidence.', 409);
  }
  if (plan.godotAndroid) checkMappedAndroidReceipt(evidence, plan);
  if (plan.iosSimulator) checkIOSSimulatorReceipt(evidence, plan.iosSimulator);
  if (plan.iosArchive) {
    checkIOSArchiveReceipt(evidence, plan.iosArchive);
    checkGodotIOSReceipt(evidence, plan);
  }
}

function checkTestEvidence(evidence, plan) {
  const matches = (receipt, command) => receipt?.tool === command.tool && receipt.line === command.line &&
    buildDigestPattern.test(receipt.outputSha256 ?? '');
  if (evidence?.kind !== 'portable-engine' || evidence.action !== 'test' ||
      !['platform', 'engine', 'version', 'configSha256', 'inputs'].every(key => isDeepStrictEqual(evidence[key], plan[key])) ||
      !Array.isArray(evidence.artifacts) || evidence.artifacts.length) {
    throw new StudioError('The worker test receipt differs from the approved test plan.', 409);
  }
  const { kind, action, engine, version, platform, configSha256, inputs, probe, checks } = evidence;
  if (plan.editorTest) {
    const report = evidence.editorTest;
    if (!report || !['engine', 'suite', 'mode', 'editorChannel'].every(key => report[key] === plan.editorTest[key]) ||
        !Number.isSafeInteger(report.passed) || report.passed < 1 || !Number.isSafeInteger(report.warnings) ||
        report.warnings < 0 || report.warnings > report.passed || !buildDigestPattern.test(report.reportSha256 ?? '') ||
        !buildDigestPattern.test(report.testsSha256 ?? '')) {
      throw new StudioError('The worker editor report differs from the approved test plan.', 409);
    }
    const { engine: testedEngine, suite, mode, passed, warnings, reportSha256, testsSha256 } = report;
    return { kind, action, engine, version, platform, configSha256, inputs, artifacts: [],
      editorTest: { engine: testedEngine, suite, mode, passed, warnings, reportSha256, testsSha256,
        ...(report.editorChannel && { editorChannel: report.editorChannel }) } };
  }
  if (!matches(evidence.probe, plan.probe) ||
      !Array.isArray(evidence.checks) || evidence.checks.length !== plan.commands.test.length ||
      !plan.commands.test.every((command, index) => matches(evidence.checks[index], command))) {
    throw new StudioError('The worker test receipt differs from the approved test plan.', 409);
  }
  return { kind, action, engine, version, platform, configSha256, inputs, probe, checks, artifacts: [] };
}

function checkStartupResult(result, plan, worker) {
  if (result?.revisionId !== plan.revisionId || result.buildId !== plan.run.id || result.launcher !== plan.target.path ||
      result.profile !== plan.target.profile || result.packageSha256 !== plan.packageSha256 || result.marker !== plan.marker ||
      !isDeepStrictEqual(result.runtime, runtimeStartupIdentity(plan.target)) ||
      !['passed', 'failed'].includes(result.outcome) || typeof result.observed !== 'boolean' ||
      (result.exitCode !== null && !Number.isInteger(result.exitCode)) || typeof result.log !== 'string' ||
      (result.outcome === 'passed' ? (!result.observed || result.exitCode !== 0 || result.reason !== null)
        : typeof result.reason !== 'string' || !result.reason)) {
    throw new StudioError('The worker startup report differs from the approved check.', 409);
  }
  const { revisionId, buildId, launcher, profile, packageSha256, marker, outcome, observed, exitCode, reason, log } = result;
  return { revisionId, buildId, launcher, profile, packageSha256, marker, outcome, observed, exitCode,
    ...(result.runtime && { runtime: result.runtime }),
    reason: reason?.slice(0, 200) ?? null, log: log.slice(-2000), worker };
}

function deliveryStatus(value, id) {
  if (value?.id !== id || !states.has(value.status)) throw new BuildNetworkUnavailable('The build worker did not confirm the delivery.');
  return value;
}

async function storeArtifact(body, destination, file) {
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
  let received = 0;
  const hash = createHash('sha256');
  const verify = new Transform({
    transform(chunk, _encoding, done) {
      received += chunk.length;
      if (received > file.bytes) return done(new StudioError('A worker file is larger than its reviewed version.', 409));
      hash.update(chunk);
      done(null, chunk);
    }
  });
  await pipeline(body ? Readable.fromWeb(body) : Readable.from([]), verify, createWriteStream(destination, { flags: 'wx', mode: 0o600 }));
  if (received !== file.bytes || hash.digest('hex') !== file.sha256) {
    throw new StudioError('A worker file does not match its reviewed size or SHA-256.', 409);
  }
  if (process.platform !== 'win32' && file.executable) await chmod(destination, 0o700);
}

export function createNetworkBuildRunner({ workers, jobs, outputRoot, webBuilds, request, clock = Date.now }) {
  const clients = new Map([...workers].map(([id, config]) => [id, createBuildClient(config, request)]));

  function target(agentId, workspace) {
    const config = workers.get(agentId);
    const key = config?.workspaces.get(workspace);
    if (!key) throw new StudioError('This Studio workspace is not assigned to that build worker.', 409);
    return { agentId, key, origin: config.origin };
  }

  function validate(agentId, action, input) {
    const approved = input?.networkBuild;
    if (!approved || approved.agentId !== agentId) {
      throw new StudioError('Draft the approved test or build from the network worker form.');
    }
    const configured = target(agentId, input.workspace);
    if (configured.origin !== approved.origin || configured.key !== approved.key) {
      throw new StudioError('The build worker mapping changed after review. Draft a new mission.', 409);
    }
    if (input.desktopStartup) {
      const plan = input.desktopStartup;
      const evidence = plan.run?.evidence;
      const launcher = evidence && platforms.has(evidence.platform) && desktopStartupTarget(evidence, evidence.platform);
      if (action !== 'test' || !launcher || !isDeepStrictEqual(launcher, plan.target) ||
          evidence.networkBuild?.worker !== workers.get(agentId).id || !buildDigestPattern.test(plan.run.id ?? '') ||
          !buildTaskPattern.test(plan.revisionId ?? '') || plan.packageSha256 !== buildDigest(evidence.artifacts) ||
          desktopStartupMarker(plan.marker) !== plan.marker) {
        throw new StudioError('Draft the startup check from a verified package produced by this mapped worker.', 409);
      }
      return clients.get(agentId);
    }
    const actions = networkPipelineActions(approved.actions);
    if (!actions.includes(action)) throw new StudioError('Draft the approved test or build from the network worker form.');
    checkPlan(input.portable, actions, approved.fingerprint);
    if (input.browserCandidate) validateMappedGodotCandidate(input.portable, input.browserCandidate);
    if (approved.sharedSource && (actions.length !== 2 || input.browserCandidate || (input.portable.webExport && !input.portable.godotWeb) ||
        !buildDigestPattern.test(input.portable.inputs.contentSha256 ?? ''))) {
      throw new StudioError('Configure a worker that can test and package the shared source.', 409);
    }
    if (actions.includes('build') && input.portable.webExport && !webBuilds) {
      throw new StudioError('Configure Studio browser storage to receive this worker export.', 409);
    }
    return clients.get(agentId);
  }

  function workerStatus(client, job) {
    return job.input.desktopStartup ? client.startupStatus(job.id) : client.status(job.id);
  }

  const transfer = createLocalWorker({ jobs, clock, async perform(job) {
    const client = validate(job.input.networkBuild.agentId, job.action, job.input);
    let staging;
    try {
      const remote = deliveryStatus(await workerStatus(client, job), job.id);
      if (['failed', 'interrupted'].includes(remote.status)) {
        return { status: remote.status, answer: (remote.answer ?? 'The remote operation did not complete.').slice(0, 8000) };
      }
      if (remote.status !== 'completed') throw new BuildNetworkUnavailable('The remote result is not ready to retrieve.');
      const worker = workers.get(job.input.networkBuild.agentId).id;
      if (job.input.desktopStartup) {
        const result = checkStartupResult(remote.result, job.input.desktopStartup, worker);
        return { status: 'completed', data: { desktopStartup: result },
          answer: result.reason ? `Packaged startup failed on ${worker}. ${result.reason}.`
            : `The packaged player reported the expected line and exited cleanly on ${worker}.` };
      }
      if (job.action === 'test') {
        const receipt = checkTestEvidence(remote.evidence, job.input.portable);
        return { status: 'completed', data: { portableEngine: { ...receipt, networkBuild: { worker } } },
          answer: `Verified the test receipt from ${worker}.\n${remote.answer ?? ''}`.slice(0, 8000) };
      }
      if (job.input.portable.webExport) {
        const provenance = checkBrowserEvidence(remote.evidence, job.input.portable, job.input.browserCandidate);
        const browserBuild = await webBuilds.receiveWorkerExport(remote.evidence.artifacts, index => client.file(job.id, index),
          build => ({ ...build, provenance: { ...provenance, networkBuild: { worker } } }));
        return { status: 'completed', data: { browserBuild },
          answer: `Received and verified ${browserBuild.files.length} browser files from ${worker}.\n${remote.answer ?? ''}`.slice(0, 8000) };
      }
      checkEvidence(remote.evidence, job.input.portable);
      const evidence = { ...remote.evidence, networkBuild: {
        worker, storagePlatform: process.platform
      } };
      await mkdir(outputRoot, { recursive: true, mode: 0o700 });
      const root = await realpath(outputRoot);
      const final = join(root, job.id);
      const outputDirectory = join(final, 'build');
      const existing = await lstat(final).catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
      let output = outputDirectory;
      if (!existing) {
        staging = await mkdtemp(join(root, 'receiving-'));
        output = join(staging, 'build');
        await mkdir(output, { mode: 0o700 });
        for (const [index, file] of evidence.artifacts.entries()) {
          await storeArtifact(await client.file(job.id, index), join(output, ...fileParts(file.path)), file);
        }
      }
      await verifyPortableResult({ id: job.id, output_directory: output, evidence });
      if (evidence.godotDesktop) await verifyMappedGodotDesktopPackage(output, evidence);
      if (evidence.iosSimulator) await verifyIOSSimulatorPackage(output, evidence.iosSimulator);
      if (evidence.iosArchive) await verifyIOSArchivePackage(output, evidence.iosArchive);
      if (staging) {
        await rename(staging, final);
        staging = undefined;
      }
      return { status: 'completed', outputDirectory, data: { portableEngine: evidence },
        answer: ('Received and verified ' + evidence.artifacts.length + ' package files from ' + evidence.networkBuild.worker +
          '.\n' + (remote.answer ?? '')).slice(0, 8000) };
    } catch (error) {
      if (error instanceof BuildNetworkUnavailable || error.name === 'AbortError' || error.name === 'TimeoutError' ||
          (error instanceof TypeError && error.cause?.code === 'UND_ERR_SOCKET')) {
        return { status: 'queued', answer: 'Waiting to retrieve the same approved worker result.' };
      }
      throw error;
    } finally {
      if (staging) await rm(staging, { recursive: true, force: true });
    }
  } });

  return {
    canBuildWeb: Boolean(webBuilds),
    specialists: [...workers.values()].map(config => ({ id: config.agentId, name: 'Build worker ' + config.id, actions: ['test', 'build'] })),
    options(workspace, agents) {
      return [...workers.values()].filter(config => agents?.includes(config.agentId) && config.workspaces.has(workspace))
        .map(config => ({ id: config.agentId, name: config.id }));
    },
    async draft(agentId, workspace, expectedMapping, requested, { sharedSource = false } = {}) {
      const actions = networkPipelineActions(requested);
      const config = target(agentId, workspace);
      if (expectedMapping && ['agentId', 'key', 'origin'].some(key => config[key] !== expectedMapping[key])) {
        throw new StudioError('The network build workspace mapping changed since the original export.', 409);
      }
      const { plan, fingerprint } = await clients.get(agentId).draft(config.key, actions, sharedSource);
      const input = { workspace, portable: plan, networkBuild: { ...config, fingerprint, ...(actions.includes('test') && { actions }),
        ...(sharedSource && { sharedSource }) } };
      validate(agentId, actions[0], input);
      return input;
    },
    validate,
    async queue({ agentId, requestId, taskId, workspace, action, input }) {
      const client = validate(agentId, action, input);
      const { key, fingerprint, actions, sharedSource } = input.networkBuild;
      const startup = input.desktopStartup;
      const proposal = input.browserCandidate;
      let candidate;
      if (proposal) {
        const { file, before, after, resultHash, resultBytes } = proposal.change;
        candidate = { missionId: proposal.missionId, taskId: proposal.taskId, baselineSource: proposal.baselineSource,
          change: { file, before, after, resultHash, resultBytes } };
      }
      jobs.enqueue({ id: requestId, taskId, workspace, action, input }, clock());
      try {
        if (startup) await verifyPortableResult(startup.run);
        const submission = startup ? client.queueStartup(requestId, { taskId, workspace: key, buildId: startup.run.id,
          revisionId: startup.revisionId, packageSha256: startup.packageSha256, marker: startup.marker })
          : client.queue(requestId, { taskId, workspace: key, fingerprint, ...(actions && { actions, action }),
            ...(sharedSource && { sharedSource }), ...(candidate && { candidate, candidateFingerprint: buildDigest(candidate) }) });
        deliveryStatus(await submission, requestId);
      } catch (error) {
        if (error instanceof BuildNetworkUnavailable || !(error instanceof StudioError)) throw error;
        const claim = jobs.claim(requestId, clock());
        if (!claim) throw error;
        jobs.finish(requestId, claim.token, { status: 'failed', answer: error.message }, clock());
      }
      return { deliveryId: requestId, status: 'queued' };
    },
    async delivery(id) {
      const job = jobs.status(id, clock());
      if (!job) throw new StudioError('The approved build worker delivery is unavailable.', 409);
      if (job.status !== 'queued') return { id, status: job.status, answer: job.answer };
      const client = validate(job.input.networkBuild.agentId, job.action, job.input);
      const remote = deliveryStatus(await workerStatus(client, job), id);
      if (remote.status !== 'completed' && remote.status !== 'failed' && remote.status !== 'interrupted') {
        return { id, status: remote.status, answer: remote.answer };
      }
      return transfer.delivery(id);
    },
    stop: transfer.stop
  };
}
