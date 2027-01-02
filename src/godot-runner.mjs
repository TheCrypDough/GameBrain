import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { androidWorkerTools, buildGodotAndroid } from './godot-android.mjs';
import { freezeGodotPackage, runGodotPackageCheck, runGodotSourceCheck, smokeInputs } from './godot-package-check.mjs';
import { buildGodotDesktopRelease } from './godot-release.mjs';
import { applyGodotScenePlacement } from './godot-scene-placement.mjs';
import { runGodotSmoke, smokeCadence } from './godot-smoke.mjs';
import { buildGodotWeb, freezeGodotWeb } from './godot-web.mjs';
import { applyGodotTuning, readGodotSettings } from './godot-tuning.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { withPlayerProject } from './player-desktop.mjs';
import { playerApplicationId } from './player-android.mjs';
import { releaseManifestText } from './release-artifacts.mjs';
import { verifyRevisionBuild } from './revision-build-evidence.mjs';
import { required } from './studio-fields.mjs';
import { testMeasurements } from './test-measurements.mjs';
import { runControlTest } from './control-measure.mjs';
import { runImportCheck } from './cast/import-runner.mjs';

const simulationNote = result => result.fixedFps
  ? ' Fixed simulation at ' + result.fixedFps + ' fps. This does not measure playback speed.' : '';

export const godotSpecialist = { id: 'gamebrain-godot', name: 'Local Godot worker', actions: ['test', 'build', 'improve'] };
export const canRunGodotPackagedCheck = scope => Boolean(scope?.agents.includes(godotSpecialist.id) &&
  scope.actions.includes('build') && scope.actions.includes('test'));

export function createGodotRunner({ jobs, outputRoot, executable = process.env.GAMEBRAIN_GODOT ?? 'godot',
  android = androidWorkerTools(), web, desktopChecks, playerGames, clock = Date.now }) {
  const platform = process.platform === 'win32' ? 'windows' : process.platform;
  if (!['linux', 'windows'].includes(platform)) throw new Error('The local Godot worker runs on Linux or Windows.');

  const stagePlayer = desktopChecks && playerGames && ((source, use, mobile = false) =>
    withPlayerProject({ ...playerGames, scratchRoot: desktopChecks.scratchRoot, android: mobile }, source, use));
  const stageWebPlayer = web && playerGames && ((source, use) =>
    withPlayerProject({ ...playerGames, scratchRoot: web.scratchRoot, webOnly: true }, source, use));
  const canMeasure = Boolean(stagePlayer && desktopChecks.scratchRoot && playerGames.libraryFiles && playerGames.store?.missions?.syncReviews);
  const canCheckControls = Boolean(desktopChecks?.scratchRoot && playerGames?.store?.missions?.controlChecks);

  async function perform(job) {
    if (job.input.controlTrial) {
      if (!canCheckControls || job.action !== 'test') throw new Error('Enable the local Godot input sample.');
      return runControlTest(job, { verify: playerGames.store.missions.controlChecks.verifyJob,
        scratchRoot: desktopChecks.scratchRoot, executable, platform });
    }
    if (job.input.syncReview || job.input.performanceCheck) {
      if (!canMeasure || job.action !== 'test' || !job.input.syncReview?.runtime || !job.input.performanceCheck?.frame) {
        throw new Error('Start a new timing review with the local Godot test enabled.');
      }
      return runImportCheck(job, { ...playerGames, scratchRoot:desktopChecks.scratchRoot, executable });
    }
    const packageCheck = job.input.godotPackage ?? job.input.godotDesktop;
    const { playerGame } = job.input;
    const mobile = packageCheck?.platform === 'android';
    if (playerGame && job.input.godotWeb) {
      const plan = job.input.godotWeb;
      if (job.action !== 'build' || !stageWebPlayer || packageCheck || !job.input.roundtableRevision ||
          !plan.sourceSha256 || !plan.expectedVersion || !plan.startupMarker || plan.preset !== 'Web' ||
          job.input.browserSource || job.input.browserCandidate) {
        throw new Error('Draft the Web build again from the private player.');
      }
      const browserBuild = await stageWebPlayer(playerGame, workspace =>
        buildGodotWeb({ ...web, workspace, executable, plan }));
      return { status: 'completed', data: { browserBuild },
        answer: 'Godot ' + browserBuild.provenance.version + ' rebuilt the saved game and exported it for a private browser check.' };
    }
    if (playerGame && (!stagePlayer || job.action !== 'build' ||
        !packageCheck?.sourceSha256 || !packageCheck.expectedVersion || job.input.packageCandidate || job.input.desktopCandidate ||
        (mobile ? !android || !job.input.roundtableAndroidRevision || job.input.roundtableDesktopRevision ||
          !packageCheck.plannedEmulator || packageCheck.playerApplicationId !== playerApplicationId(playerGame.manifest) ||
          packageCheck.expectedLog !== packageCheck.startupMarker
          : packageCheck.platform !== platform || !job.input.roundtableDesktopRevision || job.input.roundtableAndroidRevision))) {
      throw new Error('Draft a new build from the private player on this host.');
    }
    if (job.action === 'build' && packageCheck) {
      if (!desktopChecks) throw new Error('Enable staged Godot packaged checks on this host.');
      await mkdir(outputRoot, { recursive: true, mode: 0o700 });
      const outputDirectory = join(outputRoot, job.id);
      const run = workspace => runGodotPackageCheck({ ...desktopChecks, workspace, platform,
        plan: packageCheck, candidate: job.input.packageCandidate ?? job.input.desktopCandidate, executable, outputDirectory, android });
      const { result, manifest } = await (playerGame ? stagePlayer(playerGame, run, mobile) : run(job.workspace));
      const reason = result.errors ? 'The packaged game logged a startup error.' : !result.ready ? 'The expected startup marker was absent.'
        : !result.observed ? 'The expected packaged log line was absent.'
        : mobile && playerGame ? 'The signed APK matched the reviewed game data and resource references. Emulator startup passed.'
          : 'The original smoke test and packaged log check passed.';
      const manifestHash = manifest && createHash('sha256').update(releaseManifestText(manifest)).digest('hex');
      const roundtable = Boolean(job.input.roundtableDesktopRevision);
      const androidRoundtable = Boolean(job.input.roundtableAndroidRevision);
      const evidence = (roundtable || androidRoundtable) && manifest ? { ...await verifyRevisionBuild(outputDirectory, manifestHash), jobId: job.id } : undefined;
      return { status: (roundtable || playerGame) && !manifest ? 'failed' : 'completed', data: { godotPackage: result,
        ...(evidence && (androidRoundtable ? { godotAndroidBuild: evidence } : { godotDesktopBuild: evidence })) },
        answer: `Godot ${packageCheck.platform === 'android' ? 'Android' : 'desktop'} check ${result.outcome}. ${reason}`,
        ...(manifest && { outputDirectory, manifestHash }) };
    }
    if (job.action === 'build' && job.input.godotWeb) {
      if (!web) throw new Error('Enable browser build storage for the local Godot worker.');
      const candidate = job.input.browserCandidate;
      const browserBuild = await buildGodotWeb({ ...web, workspace: job.workspace, executable, plan: job.input.godotWeb,
        candidate, browserSource: job.input.browserSource });
      const { version, preset, smoke } = browserBuild.provenance;
      return { status: 'completed', data: { browserBuild }, answer: `Godot ${version} passed ${smoke} and exported ${preset}.\n` +
        `Checked ${browserBuild.files.length} browser files. ${job.input.sourcePreview ? 'Built the staged change for private play.'
          : candidate ? 'The browser retest will use this candidate.' : 'Select this build when adding a private revision.'}` };
    }
    const replay = job.input.smokeReplay;
    if (job.input.researchTrial || replay) {
      if (!desktopChecks || !replay?.sourceSha256 || !replay.expectedVersion || !replay.settingsHash ||
          job.action !== 'test' || replay.platform !== platform || job.input.researchTrial?.action !== 'repeat') {
        throw new Error('Draft the staged smoke test from a saved result on this host.');
      }
      const result = await runGodotSourceCheck({ ...desktopChecks, workspace: job.workspace, plan: replay, executable, freshProfile: true });
      return { status: 'completed', answer: 'Godot ' + result.version + ' passed the smoke test on a fresh copy.' + simulationNote(result),
        data: { godotSmoke: { version: result.version, platform, replay, ...smokeCadence(result.fixedFps) }, testMeasurements: testMeasurements([result.output]) } };
    }
    const { value: settings, hash: settingsHash } = await readGodotSettings(job.workspace);
    const entry = required(settings.smokeScript, 'Godot smoke script', 500);
    const cadence = job.action === 'test' ? smokeCadence(settings.smokeFixedFps) : {};
    const smokeTest = () => runGodotSmoke({ directory: job.workspace, entry, executable, ...cadence });
    if (job.action === 'improve' && job.input.scenePlacement) {
      const edit = job.input.scenePlacement;
      const result = await applyGodotScenePlacement(job.workspace, edit, { executable, smokeTest });
      return { status: 'completed', answer: [
        'Moved ' + edit.node + ' in ' + edit.file + ' from (' + edit.before.join(', ') + ') to (' + edit.after.join(', ') + ').',
        'Godot ' + result.version + ' verified the scene position and passed the smoke test ' + result.resource + '.',
        'Scene SHA-256 before ' + edit.baseHash,
        'Scene SHA-256 after ' + result.updatedHash,
        result.output.slice(0, 3000)
      ].join('\n') };
    }
    if (job.action === 'test' || job.action === 'improve') {
      const tuning = job.action === 'improve' ? job.input.tuning : null;
      if (job.action === 'improve' && !tuning) throw new Error('Use a reviewed Godot tuning proposal to draft an edit.');
      // Very large or linked workspaces can still use their existing smoke
      // test. Never offer to replay a result whose inputs we could not pin.
      const inputs = !tuning && desktopChecks &&
        await smokeInputs(job.workspace, desktopChecks.studioState, settingsHash, entry).catch(() => null);
      const result = tuning ? await applyGodotTuning(job.workspace, tuning, smokeTest) : await smokeTest();
      return { status: 'completed', answer: [
        ...(tuning ? [`Applied approved tuning in ${tuning.file}.`, ...Object.keys(tuning.after)
          .filter(name => tuning.after[name] !== tuning.before[name]).map(name => `${name}: ${tuning.before[name]} → ${tuning.after[name]}`)] : []),
        `Godot ${result.version} passed the headless smoke test ${result.resource}.` + simulationNote(result), result.output.slice(0, 3500)
      ].join('\n'), ...(!tuning && { data: { godotSmoke: { version: result.version, platform, ...cadence,
        ...(inputs && { replay: { ...inputs, expectedVersion: result.version, platform, ...cadence } }) },
        testMeasurements: testMeasurements([result.output]) } }) };
    }
    const marker = required(settings.startupMarker, 'Godot packaged startup marker', 300);
    await mkdir(outputRoot, { recursive: true, mode: 0o700 });
    const outputDirectory = join(outputRoot, job.id);
    const input = { directory: job.workspace, entry, outputDirectory, readyMarker: marker, executable };
    const result = job.input.androidBuild
      ? await buildGodotAndroid({ ...input, preset: job.input.androidBuild.preset, tools: android })
      : await buildGodotDesktopRelease(platform, input);
    const manifestHash = createHash('sha256').update(releaseManifestText(result)).digest('hex');
    return { status: 'completed', outputDirectory, manifestHash, answer: [
      `Godot ${result.version} exported ${result.platform} ${result.architecture} using ${result.preset}.`,
      result.platform === 'android' ? `Source smoke, APK signature, and Android API ${result.boot.api} emulator startup passed.`
        : `Source smoke and ${result.boot.frameLimit}-frame packaged startup passed.`,
      `Verified artifact files: ${result.artifacts.length}.`,
      'Select this mission build when adding a Studio revision.'
    ].join('\n') };
  }

  return { ...createLocalWorker({ jobs, perform, clock }), canMeasure, canCheckControls, canBuildAndroid: Boolean(android), canCheckAndroid: Boolean(android && desktopChecks), canBuildWeb: Boolean(web),
    ...(stageWebPlayer && { freezePlayerWeb: source => stageWebPlayer(source, async workspace => {
      const { value } = await readGodotSettings(workspace);
      const { build } = playerGames.store.revisionWebBuild(source.projectId, source.revisionId);
      return { ...await freezeGodotWeb({ ...web, workspace, preset: 'Web', executable }), startupMarker: value.startupMarker,
        hasScenes: Boolean(build.cinematic) };
    }) }),
    ...(web && { freezeWeb: (workspace, preset) => freezeGodotWeb({ ...web, workspace, preset, executable }) }),
    ...(desktopChecks && { freezeDesktop: (workspace, preset) => freezeGodotPackage({ ...desktopChecks, workspace, platform, preset, executable }) }),
    ...(stagePlayer && { freezePlayerGame: source => stagePlayer(source, workspace =>
      freezeGodotPackage({ ...desktopChecks, workspace, platform, executable })) }),
    ...(stagePlayer && android && { freezePlayerAndroid: source => stagePlayer(source, workspace =>
      freezeGodotPackage({ ...desktopChecks, workspace, platform: 'android', executable, android,
        playerApplicationId: playerApplicationId(source.manifest) }), true) }),
    ...(desktopChecks && android && { freezeAndroid: (workspace, { preset, expectedLog }) =>
      freezeGodotPackage({ ...desktopChecks, workspace, platform: 'android', preset, expectedLog, executable, android }) }),
    desktopPlatform: desktopChecks ? platform : null };
}
