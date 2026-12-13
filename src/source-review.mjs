import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { realpath } from 'node:fs/promises';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { createOllamaBackend } from './ollama-runner.mjs';
import { reviewWithCodex } from './openbot-source/local-codex-turn.mjs';
import { applySourceChange, restoreSourceChange, sourceChangeProposal } from './source-changes.mjs';
import { checkCorrection, correctionContext, draftAssignments, matchesSourcePlan, proposeTogether, validateAssignments, validateSourceProposal } from './source-team.mjs';
import { validateShortlist } from './source-coordinator.mjs';
import { StudioError, required } from './studio-fields.mjs';
import { readSelected, sourceReviewLimits } from './source-files.mjs';
import { browserWorkspaceDigest } from './staged-workspace.mjs';

export const sourceSpecialist = { id: 'gamebrain-codex-source-review', name: 'Project Source Review Specialist', actions: ['plan', 'improve'] };
const execute = promisify(execFile);
export async function applyReviewedSource(workspace, input, studioState) {
  const { sourceChange, browserApply } = input;
  validateSourceProposal(sourceChange);
  if (input.sourceRestore) return restoreSourceChange(workspace, sourceChange);
  if (browserApply) {
    if (!studioState) throw new Error('The Studio state directory is needed to verify this browser repair before applying it.');
    const { baselineSha256, sourceSha256, tool, assets } = browserApply;
    const digest = tool === 'portable'
      ? await (await import('./portable-engine.mjs')).portableWebSourceDigest(workspace, browserApply)
      : await browserWorkspaceDigest(workspace, await realpath(studioState), tool, assets);
    if (digest !== baselineSha256 && digest !== sourceSha256) {
      throw new Error('The working source no longer matches the passing repair or its baseline. Review the workspace before applying the edit.');
    }
  }
  return applySourceChange(workspace, sourceChange);
}

export function createSourceReviewRunner({ jobs, scratchRoot, studioState, model, address,
  executable = process.env.GAMEBRAIN_CODEX ?? (process.platform === 'win32' ? 'codex.exe' : 'codex'), open }) {
  if (!['codex', 'codex.exe'].includes(executable) && !isAbsolute(executable)) {
    throw new Error('Set GAMEBRAIN_CODEX to Codex on PATH or the absolute path to the native executable.');
  }
  const backend = createOllamaBackend({ model, address });
  async function availableDigest() {
    const [, digest] = await Promise.all([
      execute(executable, ['--version'], { timeout: 5000, maxBuffer: 64 * 1024, windowsHide: true }), backend.installedDigest()
    ]);
    return digest;
  }

  function validate(input) {
    if (!input || !Array.isArray(input.files) || !input.files.length || typeof input.model !== 'string' || !input.model ||
      (input.proposeChange && !input.team && !input.leadTaskId && input.files.length !== 1) ||
      (input.team && (!input.proposeChange || input.repair)) ||
      typeof input.question !== 'string' || !input.question.trim() || input.question.length > sourceReviewLimits.question ||
      typeof input.digest !== 'string' || !/^[a-f0-9]{64}$/u.test(input.digest)) {
      throw new StudioError('Draft a source review in Workbench with files selected from the project.', 409);
    }
    if (input.team) validateAssignments(input.team, input.files);
    else if (input.leadTaskId) validateShortlist(input.files);
    if (input.correction && (!input.proposeChange || !matchesSourcePlan(input.correction.prior, input))) {
      throw new StudioError('Check the original proposal before retrying this preview.', 409);
    }
  }

  async function perform(job) {
    if (job.action === 'improve') return applyReviewedSource(job.workspace, job.input, studioState);
    const sourceReview = job.input.sourceReview;
    validate(sourceReview);
    if (sourceReview.leadTaskId && !sourceReview.team) throw new Error('The source team needs the Main Studio Agent’s completed assignments.');
    if (sourceReview.model !== model) throw new Error('The configured local model changed. Draft a new source review.');
    const selected = await readSelected(job.workspace, sourceReview.files.map(file => file.path), sourceReview.proposeChange, Boolean(sourceReview.team));
    if (selected.some(({ file }, index) => file.sha256 !== sourceReview.files[index].sha256 || file.bytes !== sourceReview.files[index].bytes)) {
      throw new Error('The project files changed after this review was drafted. Draft a new review for the current bytes.');
    }
    if (await backend.installedDigest() !== sourceReview.digest) throw new Error('The local model changed. Draft a new source review.');
    const { canvasEdit, canvasReplyPlan, projectDecisions } = job.input;
    const context = { ...(canvasEdit && { canvasOption: { title: canvasEdit.selected.title, goal: canvasEdit.selected.goal,
        suggestion: canvasEdit.selected.tasks.map(task => task.instructions), focus: canvasReplyPlan.focus,
        ...(projectDecisions?.length && { decisions: projectDecisions }) } }),
      question: sourceReview.question, ...(sourceReview.finding && { finding: sourceReview.finding }),
      ...(!canvasEdit && sourceReview.coordinate && projectDecisions?.length && { decisions: projectDecisions }),
      ...(sourceReview.repair && { repair: sourceReview.repair }) };
    const turn = async payload => {
      const answer = await reviewWithCodex({ scratchRoot, executable, model, port: backend.port, payload, open });
      if (await backend.installedDigest() !== sourceReview.digest) throw new Error('The local model changed during the review.');
      return answer;
    };
    const { correction } = sourceReview;
    if (sourceReview.team) return proposeTogether(sourceReview.team, selected, context, turn, correction);
    const answer = await turn({ ...context,
      ...(correction && { correction: correctionContext(correction, correction.prior) }),
      ...(sourceReview.proposeChange && { proposeChange: true }),
      files: selected.map(({ file, source }) => ({ path: file.path, source })) });
    if (sourceReview.proposeChange) {
      const result = sourceChangeProposal(selected[0], answer);
      if (correction) {
        const change = result.data?.sourceChange;
        if (!change || !selected[0].source.replace(change.before, () => change.after).trim()) {
          throw new Error('The specialist did not return a usable correction.');
        }
        checkCorrection(change, correction);
      }
      if (sourceReview.repair && (!result.data?.sourceChange ||
        sourceReview.repair.tried.some(change => change.resultHash === result.data.sourceChange.resultHash))) {
        return { status: 'failed', answer: result.data?.sourceChange
          ? 'The specialist proposed the same replacement as an earlier failed attempt.' : result.answer };
      }
      return result;
    }
    return { status: 'completed', answer };
  }

  const worker = createLocalWorker({ jobs, perform });
  return {
    ...worker, validate, validateChange: validateSourceProposal,
    async ready() { return Boolean(await availableDigest()); },
    async draft(workspace, input) {
      const paths = required(input.paths, 'Project files', sourceReviewLimits.pathList).split(/\r?\n/u).map(path => path.trim()).filter(Boolean);
      const question = required(input.question, 'Review question', sourceReviewLimits.question);
      const coordinate = input.sourceLead === 'yes';
      const team = !coordinate && input.sourceTeam === 'yes' && draftAssignments(paths, input);
      const proposeChange = coordinate || Boolean(team) || input.proposeChange === 'yes';
      if (!coordinate && !team && proposeChange && paths.length !== 1) throw new StudioError('Select one file for a source change proposal.');
      const [files, digest] = await Promise.all([readSelected(workspace, paths, proposeChange, coordinate || Boolean(team)), availableDigest().catch(() => {
        throw new StudioError('Make native Codex and the configured Ollama text model available on this host.', 409);
      })]);
      const metadata = files.map(({ file }) => file);
      if (coordinate) validateShortlist(metadata);
      return { files: metadata, model, digest, question, ...(proposeChange && { proposeChange }), ...(team && { team }),
        ...(coordinate && { coordinate }) };
    },
    queue(task) {
      if (task.action === 'improve') return worker.queue(task);
      const { sourceReview, canvasEdit, canvasReplyPlan, projectDecisions } = task.input;
      return worker.queue({ ...task, input: { sourceReview, model: sourceReview.model, digest: sourceReview.digest, provider: 'codex-local',
        ...(canvasEdit && { canvasEdit, canvasReplyPlan }), ...((canvasEdit || sourceReview.coordinate) && { projectDecisions }) } });
    }
  };
}
