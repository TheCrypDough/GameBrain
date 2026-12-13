import { isDeepStrictEqual } from 'node:util';
import { findSpecialist, specialistTeams } from './specialist-roster.mjs';
import { EmptySourceResult, sourceChangeProposal, validateSourceChange } from './source-changes.mjs';
import { StudioError, required } from './studio-fields.mjs';

const reviewer = findSpecialist('qa-playtest-lead');
const builders = new Set(specialistTeams.flatMap(team => team.specialists.map(role => role.id)));
const key = path => path.normalize('NFC').toLowerCase();

export const comparisonQuoteLimit = 120;
export const comparisonBrief = ({ before, after }) => 'Replace ' + before + ' with ' + after + ' and preserve other behavior.';

function matchesBrief({ comparison, instruction }) {
  if (comparison === undefined) return true;
  return comparison && Object.keys(comparison).length === 2 && comparison.before !== comparison.after &&
    [comparison.before, comparison.after].every(value => typeof value === 'string' && value.trim() &&
      value.length < comparisonQuoteLimit && value.isWellFormed() && !value.includes('\0')) &&
    instruction === comparisonBrief(comparison);
}

export function validateAssignments(team, files) {
  if (!Array.isArray(team) || team.length < 2 || team.length > 4 || files.length !== team.length ||
      team.some((member, i) => !member || member.path !== files[i]?.path || typeof member.path !== 'string' ||
        !builders.has(member.roleId) || typeof member.instruction !== 'string' || !member.instruction.trim() ||
        member.instruction.length > 350 || !matchesBrief(member)) ||
      new Set(team.map(member => key(member.path))).size !== team.length ||
      new Set(team.map(member => member.roleId)).size !== team.length) {
    throw new StudioError('Assign a different roster specialist and a brief to each of two to four distinct project files.');
  }
}

export function draftAssignments(paths, input) {
  const team = paths.map((_, i) => ({ path: input['teamPath' + i], roleId: input['role' + i],
    instruction: required(input['instruction' + i], 'File brief', 350) }));
  validateAssignments(team, paths.map(path => ({ path })));
  return team;
}

export const previewHashes = change => (change.changes ?? [change]).map(item => item.resultHash);

export function checkCorrection(change, correction) {
  if (!correction) return;
  const hashes = previewHashes(change);
  if (correction.tried.some(previous => isDeepStrictEqual(previous, hashes))) {
    const reason = change.diagnosis ? ' QA selected ' + correction.prior.team[change.diagnosis.index].path + '. ' + change.diagnosis.guidance : '';
    throw new Error('This proposal repeats a failed preview. The original check still needs a different change.' + reason);
  }
  if (!correction.prior.changes) return;
  const target = change.diagnosis?.index;
  if (!Number.isInteger(target) || !change.changes?.[target] ||
      correction.prior.changes.some((edit, i) => i !== target && !isDeepStrictEqual(change.changes[i], edit))) {
    throw new Error('The correction changed work outside the selected assignment.');
  }
}

export function correctionContext(correction, previous, guidance) {
  const { before, after } = previous;
  const { observedText, expectedText } = correction.feedback;
  const literal = observedText?.trim() && expectedText && after.includes(observedText) && !before.includes(observedText);
  return { previous: { before, after }, failedCheck: correction.feedback, ...(guidance && { guidance }),
    ...(literal && { textMismatch: { replace: observedText, with: expectedText } }) };
}

async function diagnose(team, correction, question, turn) {
  const edits = correction.prior.changes.map(({ before, after }, i) =>
    ({ number: i + 1, path: team[i].path, instruction: team[i].instruction, before, after }));
  const { observedText } = correction.feedback;
  const matches = observedText?.trim() && edits.filter(edit => edit.after.includes(observedText) && !edit.before.includes(observedText));
  const response = await turn({ question, teamDiagnosis: { edits, failedCheck: correction.feedback,
    ...(matches?.length === 1 && { fileIntroducingObservedText: matches[0].number }) } });
  let choice;
  try { choice = JSON.parse(response); } catch { throw new Error('The QA lead returned no readable diagnosis.'); }
  const guidance = required(choice?.guidance, 'QA guidance', 400);
  if (choice.file === 0) throw new Error('The QA lead stopped the repair. ' + guidance);
  const index = choice.file - 1;
  if (!Number.isSafeInteger(choice.file) || !team[index]) throw new Error('The QA lead chose a file outside this team.');
  return { index, guidance };
}

// One scheduled job owns the workspace. Only read-only turns can overlap.
export async function proposeTogether(team, selected, context, turn, correction) {
  validateAssignments(team, selected.map(item => item.file));
  if (correction && !matchesSourcePlan(correction.prior, { team, files: selected.map(item => item.file) })) {
    throw new Error('The failed preview no longer matches the approved team assignments.');
  }
  const changes = [];
  const start = performance.now();
  const diagnosis = correction && await diagnose(team, correction, context.question, turn);
  const elapsed = () => Math.round(performance.now() - start);
  async function propose(member, index) {
    if (diagnosis && diagnosis.index !== index) return correction.prior.changes[index];
    const { file, source } = selected[index];
    const specialist = findSpecialist(member.roleId);
    const startedMs = elapsed();
    try {
      const comparison = !diagnosis && member.comparison;
      let match;
      if (comparison) {
        const { before, after } = comparison;
        const offset = source.indexOf(before);
        if (offset < 0 || source.lastIndexOf(before) !== offset) {
          throw new Error('The lead’s original text no longer matches exactly once.');
        }
        const line = source.slice(0, offset).split('\n').length;
        match = { line, before, after, excerpt: source.slice(Math.max(0, offset - 90), offset + before.length + 90) };
      }
      const request = { ...context, proposeChange: true,
        assignment: { specialist, instruction: member.instruction, path: member.path },
        ...(diagnosis && { correction: correctionContext(correction, correction.prior.changes[index], diagnosis.guidance) }),
        files: [{ path: file.path, source }], ...(match && { verifiedMatch: match }) };
      for (let attempt = 1; attempt <= 2; attempt++) {
        const answer = await turn(attempt === 1 ? request : { ...request, retryEmptyFile: true });
        let change;
        try {
          const proposal = sourceChangeProposal(selected[index], answer);
          change = proposal.data?.sourceChange;
          if (!change) throw new Error('No exact replacement was proposed. ' + proposal.answer);
        } catch (error) {
          if (error instanceof EmptySourceResult) continue;
          throw error;
        }
        if (source.replace(change.before, () => change.after).trim()) {
          return { ...change, startedMs, finishedMs: elapsed(), attempts: attempt };
        }
      }
      throw new Error('The specialist would leave the file empty even after a correction. No team edits were staged.');
    } catch (error) {
      throw new Error(specialist.name + ' · ' + file.path + ' · ' + error.message);
    }
  }
  for (let i = 0; i < team.length; i += 2) {
    const batch = await Promise.allSettled(team.slice(i, i + 2).map((member, j) => propose(member, i + j)));
    const failure = batch.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
    changes.push(...batch.map(result => result.value));
  }
  checkCorrection({ diagnosis, changes }, correction);
  const review = await turn({ question: context.question, teamReview: { reviewer, ...(diagnosis && { failedCheck: correction.feedback }),
    edits: changes.map(({ before, after, line }, i) => ({ ...team[i], before, after, line })) } });
  const summary = 'Team proposal · ' + team.length + ' files';
  const sourceChange = { team, changes, summary, ...(diagnosis && { diagnosis }), review: required(review, 'QA lead review', 12000) };
  return { status: 'completed', answer: summary + ' reviewed by ' + reviewer.name + '. Check the edits and playtest together.',
    data: { sourceChange } };
}

export function validateSourceProposal(change) {
  if (!change?.changes) return validateSourceChange(change);
  if (change.file || !Array.isArray(change.changes) || typeof change.review !== 'string' || !change.review.trim()) {
    throw new StudioError('Choose a complete, reviewed team proposal.', 409);
  }
  change.changes.forEach(validateSourceChange);
  validateAssignments(change.team, change.changes.map(edit => edit.file));
}

export function matchesSourcePlan(change, plan) {
  try {
    validateSourceProposal(change);
    return isDeepStrictEqual(change.team, plan.team) &&
      isDeepStrictEqual((change.changes ?? [change]).map(edit => edit.file), plan.files);
  } catch {
    return false;
  }
}
