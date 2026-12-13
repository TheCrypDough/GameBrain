import { isDeepStrictEqual } from 'node:util';
import { findSpecialist, specialistTeams } from './specialist-roster.mjs';
import { EmptySourceResult, sourceChangeProposal, validateSourceChange } from './source-changes.mjs';
import { StudioError, required } from './studio-fields.mjs';

const reviewer = findSpecialist('qa-playtest-lead');
const builders = new Set(specialistTeams.flatMap(team => team.specialists.map(role => role.id)));
const key = path => path.normalize('NFC').toLowerCase();

export function validateAssignments(team, files) {
  if (!Array.isArray(team) || team.length < 2 || team.length > 4 || files.length !== team.length ||
      team.some((member, i) => !member || member.path !== files[i]?.path || typeof member.path !== 'string' ||
        !builders.has(member.roleId) || typeof member.instruction !== 'string' || !member.instruction.trim() || member.instruction.length > 350) ||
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

// One scheduled job owns the workspace. Only read-only turns can overlap.
export async function proposeTogether(team, selected, context, turn) {
  validateAssignments(team, selected.map(item => item.file));
  const changes = [];
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  async function propose(member, index) {
    const { file, source } = selected[index];
    const specialist = findSpecialist(member.roleId);
    const startedMs = elapsed();
    try {
      const request = { ...context, proposeChange: true,
        assignment: { specialist, instruction: member.instruction, path: member.path },
        files: [{ path: file.path, source }] };
      for (let attempt = 1; attempt <= 2; attempt++) {
        const answer = await turn(attempt === 1 ? request : { ...request, retryEmptyFile: true });
        let change;
        try { change = sourceChangeProposal(selected[index], answer).data?.sourceChange; }
        catch (error) {
          if (error instanceof EmptySourceResult) continue;
          throw error;
        }
        if (!change) throw new Error('No exact replacement was proposed.');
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
  const review = await turn({ question: context.question, teamReview: { reviewer,
    edits: changes.map(({ before, after, line }, i) => ({ ...team[i], before, after, line })) } });
  const summary = 'Team proposal · ' + team.length + ' files';
  const sourceChange = { team, changes, summary, review: required(review, 'QA lead review', 12000) };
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
