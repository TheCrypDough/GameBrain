import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { studioLead } from '../../src/lead-review.mjs';
import { specialistConsultant } from '../../src/specialist-roster.mjs';

// Script only the local model. Use the real saved film, account result,
// mission runner and proposal route in both film rehearsals.
export function filmCheckReply(packet) {
  assert.doesNotMatch(JSON.stringify(packet), /second chime|private note about taking|private viewer observation/iu);
  const content = packet.crew ? Object.fromEntries(packet.crew.map(member => [member.id, 'Inspect the cue as ' + member.role]))
    : packet.assignments ? {
      repeat: { watchFor: 'Does the sound end early?', limitation: 'One playback setup.' },
      vary: { change: 'Use a lower volume.', watchFor: 'Is the cue still clear?', limitation: 'Only changes the level.' },
      recommendation: 2, rationale: 'Listen to the end of the cue.'
    } : packet.delegatedTask.previous ? 'Keep the same picture while comparing sound.' : 'Listen to the cue at the transition.';
  return { complete: true, message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) } };
}

export async function runFilmCheck({ project, store, root, followup, post, step, interactive }) {
  const id = followup.split('/').at(-1);
  const { checkId, reference } = store.workbench.repeatReview(project, id);
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
    agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan'] });
  const actionToRepeat = interactive ? 'Choose the echo path.' : 'Play through the cut.';
  const location = await post(followup + '/repeat-review', { scopeId, requestId: randomUUID(), checkId, actionToRepeat,
    observation: 'I want to hear where the sound ends.' });
  const mission = path => store.missions.details(project, path.split('/').at(-1));
  const draft = mission(location);
  assert.equal(draft.workbenchFinding.finding_id, id);
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.canvasReference, reference);
  assert.equal(draft.canvasReference.view?.ms, interactive ? undefined : 1125);
  assert.deepEqual(draft.tasks.map(task => task.specialist), ['Cinematics & Editorial Lead', 'Editor',
    interactive ? 'Playability Specialist' : 'Sound Effects Designer', 'Main Studio Agent']);
  await post(location + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  for (let i = 0; i < draft.tasks.length * 2; i++) await step();
  const proposal = mission(location).tasks.at(-1);
  assert.equal(proposal.run_state, 'completed', proposal.answer);
  const next = mission(await post(location + '/tasks/' + proposal.id + '/proposal', { option: '1' }));
  assert.equal(next.state, 'draft');
  for (const text of [next.goal, next.tasks[0].instructions]) {
    assert.ok(text.includes(actionToRepeat) && text.includes('Use a lower volume.'));
  }
  assert.equal(next.workbenchFinding.finding_id, id);
  assert.equal(next.tasks[0].specialist, draft.tasks[2].specialist);
  assert.deepEqual(next.canvasReference, reference);
}
