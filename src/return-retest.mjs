import { isDeepStrictEqual } from 'node:util';
import { eventRoute, returnGoal, returnMove } from './cinematic-check.mjs';
import { assembleCinematics, cinematicScenes, cinematicSource, revisedScene } from './game-cinematics.mjs';
import { StudioError } from './studio-fields.mjs';
import { sourceReviewLimits } from './source-files.mjs';
import { webBuildFingerprint } from './web-build.mjs';

// A comparison uses the saved input and assertion. A new scenario starts a
// separate test on Canvas, even when the same shot is involved.
export function originalExit(reports, projectId, id) {
  const report = reports.get(projectId, id);
  const check = report.cinematicReturn;
  if (!check || check.trials?.length !== 2 || check.trials[0].skip !== false || check.trials[1].skip !== true) {
    throw new StudioError('Choose a completed Watch and Skip check.', 409);
  }
  const original = reports.exitBuild(projectId, report.revisionId);
  const trigger = reports.get(projectId, check.reportId);
  const route = eventRoute(original.build, trigger);
  if (!route || route.event !== check.event || report.profile !== route.profile ||
      report.manifestSha256 !== webBuildFingerprint(original.build)) {
    throw new StudioError('The earlier check no longer matches its saved game.', 409);
  }
  return { report, check, original, trigger, route };
}

export function matchingPreview(reports, projectId, before, previewId) {
  const preview = reports.get(projectId, previewId);
  const game = reports.exitBuild(projectId, preview.revisionId);
  if (preview.exit_repair !== before.report.id || preview.outcome !== 'passed' ||
      preview.manifestSha256 === before.original.build.cinematic.fingerprint ||
      game.position <= before.original.position || game.build.cinematic || game.build.playableFilm ||
      preview.manifestSha256 !== webBuildFingerprint(game.build) || preview.profile !== before.trigger.profile ||
      preview.passed !== preview.total || preview.total !== before.trigger.steps.length ||
      !isDeepStrictEqual(preview.steps, before.trigger.steps)) {
    throw new StudioError('Use the passing preview from this correction with the original player inputs.', 409);
  }
  return { ...game, preview };
}

export async function restoreScenes({ store, webBuilds, libraryFiles, projectId, before, preview, label }, verify) {
  const previous = before.original.build.cinematic;
  const { build, id: revisionId } = preview;
  const source = await cinematicSource(webBuilds, build, 'custom');
  const scenes = cinematicScenes(store, projectId, previous);
  const fields = { label, fingerprint: source.fingerprint };
  previous.cues.forEach((cue, i) => {
    fields['clip' + i] = cue.versionId;
    fields['when' + i] = 'custom';
    fields['event' + i] = cue.event;
  });
  return assembleCinematics({ projectId, revisionId, build, source, fields, store, webBuilds, libraryFiles, previous, scenes },
    (name, candidate) => {
      verify();
      const baseline = before.report.id;
      const previewId = preview.preview.id;
      candidate.cinematic.returnRepair = { baseline, previewId };
      if (exitChange(before, { position: preview.position, build: candidate }) !== 'Game source') {
        throw new StudioError('Keep every original scene, caption and return cue for this comparison.', 409);
      }
      if (store.browserQaJobs.restoredGame(projectId, baseline, previewId)) {
        throw new StudioError('This preview already has its scenes. Reopen the comparison.', 409);
      }
      return store.addRevision(projectId, { destination: 'browser', label: name,
        notes: `Reused the scenes from ${before.original.label} on ${preview.label}. Test both exits at ${before.check.event}.`
      }, null, null, candidate);
    });
}

export function exitChange(before, candidate) {
  if (candidate.position <= before.original.position || !candidate.build.cinematic) return;
  const original = before.original.build.cinematic;
  const next = candidate.build.cinematic;
  const change = revisedScene(original, next);
  if (change?.event === before.check.event) {
    return change.picture && change.captions ? 'Video and captions' : change.picture ? 'Video' : 'Captions';
  }
  if (next.returnRepair?.baseline === before.report.id && next.kind === 'custom' &&
      next.fingerprint !== original.fingerprint && isDeepStrictEqual(original.cues, next.cues)) return 'Game source';
}

export function retestPlan(reports, projectId, baselineId, revisionId) {
  const before = originalExit(reports, projectId, baselineId);
  const next = reports.exitBuild(projectId, revisionId);
  const change = exitChange(before, next);
  if (!change) throw new StudioError('Choose a later correction for this event with the other scenes unchanged.', 409);
  const film = next.build.cinematic;
  const trigger = change === 'Game source'
    ? matchingPreview(reports, projectId, before, film.returnRepair.previewId).preview : before.trigger;
  const route = eventRoute(next.build, trigger);
  if (!route || !isDeepStrictEqual(route.route, before.route.route)) throw new StudioError('The original approach changed.', 409);
  const { action, expected, trials } = before.check;
  return { ...route, action, expected, baseline: { id: baselineId, revisionId: before.report.revisionId,
    label: before.original.label, manifestSha256: before.report.manifestSha256, trials, change } };
}

export function repairContext(before) {
  const { report, check, trigger } = before;
  const attempts = check.trials.map(({ skip, problem, color }) =>
    (skip ? 'Skip' : 'Watch') + ' ' + (problem ? 'failed' : 'passed') + (color ? ' at ' + color : '')).join(', ');
  const move = returnMove(check.action);
  const goal = returnGoal(check.expected);
  let question = `Repair the return from window.GameBrainCinematics?.play('${check.event}'). ${attempts}. ` +
    `QA data only. After "${move}" expect "${goal}". Restore controls and state on both exits and on error.`;
  const problems = [...new Set(check.trials.map(trial => trial.problem).filter(Boolean))];
  for (const detail of [...problems, 'Keep a single call at the accepted transition. Explain if it is missing.']) {
    if (question.length + detail.length + 1 <= sourceReviewLimits.question) question += ' ' + detail;
  }
  return { id: report.id, event: check.event, attempts, question, missionId: trigger.mission_id,
    playtest: { profile: trigger.profile, steps: trigger.steps } };
}
