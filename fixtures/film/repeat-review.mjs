import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { browserQaSpecialist } from '../../src/browser-qa-plan.mjs';
import { studioLead } from '../../src/lead-review.mjs';
import { specialistConsultant } from '../../src/specialist-roster.mjs';

// Script only the local model. Use the real saved film, account result,
// mission runner and proposal route in both film rehearsals.
export function filmCheckReply(packet) {
  assert.doesNotMatch(JSON.stringify(packet), /second chime|private note about taking|private viewer observation/iu);
  const content = packet.crew ? Object.fromEntries(packet.crew.map(member => [member.id, 'Inspect the cue as ' + member.role]))
    : packet.assignments && !packet.experiment ? {
      recommendation: 1, rationale: 'Check the level.',
      options: ['Listen at the cut', 'Watch the transition'].map((title, i) => ({
        title, goal: 'Review the ending.', tradeoff: 'One setup.',
        tasks: [{ assignment: packet.assignments[i].number, action: 'plan', instructions: 'Plan a screening.' }]
      }))
    } : packet.assignments ? {
      repeat: { watchFor: 'Does the sound end early?', limitation: 'One playback setup.' },
      vary: { change: 'Use a lower volume.', watchFor: 'Is the cue still clear?', limitation: 'Only changes the level.' },
      recommendation: 2, rationale: 'Listen to the end of the cue.'
    } : packet.delegatedTask.previous ? 'Keep the same picture while comparing sound.' : 'Listen to the cue at the transition.';
  return { complete: true, message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) } };
}

export async function runFilmCheck({ project, store, root, followup, post, step, interactive, page, origin }) {
  const id = followup.split('/').at(-1);
  const { checkId, reference } = store.workbench.repeatReview(project, id);
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
    agentIds: [specialistConsultant.id, studioLead.id, ...(interactive ? [browserQaSpecialist.id] : [])],
    actions: interactive ? ['plan', 'test'] : ['plan'] });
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
  const base = '/studio/projects/' + project;
  const trial = base + '/canvas?check=' + next.id;
  const fields = { scopeId, requestId: randomUUID(), intent: 'observe',
    observed: 'The sound carries through the cut.', changed: 'At a lower level I can still hear it.' };
  if (page) {
    await page.goto(origin + base + '/missions/' + next.id);
    await page.getByRole('link', { name: 'Try this check on Canvas' }).click();
    await page.waitForURL(origin + trial);
    const panel = page.locator('.lc-check');
    assert.ok((await panel.innerText()).includes(actionToRepeat));
    if (interactive) {
      const film = page.frameLocator('iframe');
      await film.getByRole('button', { name: 'Start film', exact: true }).click();
      await film.getByRole('button', { name: 'Follow the echo' }).click();
      await film.getByRole('heading', { name: 'The end' }).waitFor();
      await panel.locator('summary').click();
      const replay = { scopeId, requestId: await panel.locator('details [name=requestId]').inputValue(), intent: 'replay' };
      await panel.getByRole('button', { name: 'Draft browser replay' }).click();
      const link = panel.locator('details [role=status] a');
      await link.waitFor();
      const run = await post(trial, replay);
      assert.equal(await link.getAttribute('href'), run);
      const staged = mission(run);
      assert.equal(staged.state, 'draft');
      const qa = JSON.parse(staged.tasks[0].input).browserQa;
      assert.equal(qa.revisionId, reference.revisionId);
      assert.equal(qa.film, true);
      assert.equal(qa.profile, reference.tests[0].profile);
      await post(run + '/authorize', { mode: 'mission', reviewed: staged.reviewKey });
      await step();
      await step();
      const task = mission(run).tasks[0];
      const result = store.browserQaJobs.get(project, task.delivery_id);
      assert.equal(result.reported_finding_id, id);
      assert.equal(result.outcome, 'passed');
      assert.notEqual(result.id, checkId);
      assert.throws(() => store.missions.teamChecks.discussion(project, next.id, checkId), /replay changed/u);
      await page.goto(origin + run);
      await page.getByRole('link', { name: 'Return to the check on Canvas' }).click();
      await page.waitForURL(origin + trial);
      const attach = panel.getByLabel('Include the script result above');
      assert.equal(await attach.isChecked(), false);
      await attach.check();
      fields.reportId = result.id;
    } else {
      await page.waitForFunction(() => document.querySelector('video')?.currentTime === 1.125);
      await page.locator('video').evaluate(v => {
        v.addEventListener('seeking', () => { v.dataset.firstSeek = v.currentTime; }, { once: true });
      });
      await page.getByRole('button', { name: 'Replay around 1.125 s' }).tap();
      await page.waitForFunction(() => document.querySelector('video').dataset.firstSeek);
      const start = await page.locator('video').evaluate(v => { v.pause(); return +v.dataset.firstSeek; });
      assert.ok(start >= .125 && start < .3, String(start));
    }
    const form = panel.locator('form').last();
    await form.locator('[name=observed]').fill(fields.observed);
    await form.locator('[name=changed]').fill(fields.changed);
    fields.requestId = await form.locator('[name=requestId]').inputValue();
    await form.getByRole('button', { name: 'Draft a team follow-up' }).click();
    await form.locator('[role=status] a').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  const review = await post(trial, fields);
  const returned = mission(review);
  assert.equal(returned.state, 'draft');
  assert.deepEqual(returned.tasks.map(task => task.specialist), draft.tasks.map(task => task.specialist));
  assert.equal(returned.canvasReference.revisionId, reference.revisionId);
  assert.deepEqual(returned.canvasReference.tests.map(r => r.id), interactive ? [fields.reportId] : []);
  assert.equal(returned.canvasReference.view.ms, interactive ? null : 1125);
  assert.ok(returned.goal.includes(fields.observed) && returned.goal.includes(fields.changed));
  assert.ok(returned.canvasQuestion.source.body.includes(actionToRepeat));
  await post(review + '/authorize', { mode: 'mission', reviewed: returned.reviewKey });
  for (let i = 0; i < 8; i++) await step();
  assert.equal(mission(review).complete, true);
  assert.equal(store.workbench.details(project, id).retests.length, 0);
}
