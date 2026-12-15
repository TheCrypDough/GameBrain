import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { browserQaSpecialist } from '../../src/browser-qa-plan.mjs';
import { studioLead } from '../../src/lead-review.mjs';
import { specialistConsultant } from '../../src/specialist-roster.mjs';

// Script only the local model. Use the real saved film, account result,
// mission runner and proposal route in both film rehearsals.
export function filmObservationReply(packet) {
  const report = packet.releaseObservation;
  assert.doesNotMatch(JSON.stringify(packet), /Private viewer observation|private note about taking|second chime|\.mp4/u);
  if (report?.kind === 'branching') {
    assert.match(report.path, /Follow the echo/u);
    assert.equal(report.positionMs, null);
  } else if (report) assert.equal(report.positionMs, 950);
  const content = !report ? { choice: 'first', ...(packet.priorHandoff && { question: 'When do you expect to hear the cue?' }) }
    : packet.priorHandoff
      ? { edit: report.kind === 'branching' ? 'consequence' : 'sync', question: 'Which timing clarifies the outcome?' }
      : { hypothesis: 'The sound may trail the picture.', alternative: 'The image may anticipate the sound.' };
  return { complete: true, message: { role: 'assistant', content: JSON.stringify(content) } };
}

export async function discussFilmObservation({ store, project, revisionId, page, origin, post, send, step, interactive, scopeId }) {
  const base = '/studio/projects/' + project;
  const path = base + '/canvas';
  const check = await post(base + '/conversation/release-check', { scopeId, revisionId, key: store.releaseGuide(project, revisionId).key });
  async function finish(id) {
    const read = () => store.missions.details(project, id);
    assert.equal(read().state, 'ready');
    for (let i = 0; i < 4; i++) await step();
    assert.ok(read().complete, JSON.stringify(read().tasks.map(task => task.answer)));
    return read();
  }
  const question = await finish(check.split('/').at(-1));
  const brief = interactive ? 'The echo leads to the other ending.' : 'The bell lands after the picture changes.';
  const fields = { scopeId, revisionId, id: randomUUID(), checkInTask: question.tasks[1].id,
    source: interactive ? 'web' : 'preview', brief, ...(!interactive && { positionMs: '950' }) };
  if (!interactive) assert.equal((await send(path, { ...fields, positionMs: '8000000' })).status, 400);
  if (page) {
    await page.goto(origin + path + '?revision=' + revisionId);
    await page.getByRole('button', { name: 'Report what I noticed' }).click();
    if (interactive) {
      const route = page.getByLabel('Which path did you try?');
      fields.route = await route.locator('option').filter({ hasText: /Choose “Follow the echo”/u }).first().getAttribute('value');
      fields.manifest = await route.getAttribute('data-manifest');
      assert.equal((await send(path, { ...fields, manifest: 'f'.repeat(64) })).status, 409);
      assert.equal((await send(path, { ...fields, route: 's1-s15' })).status, 409);
      await route.selectOption(fields.route);
    } else {
      await page.locator('video.review-video').evaluate(el => { el.currentTime = 0.950; });
      await page.waitForFunction(() => {
        const video = document.querySelector('video.review-video');
        return video.readyState && !video.seeking && Math.round(video.currentTime * 1000) === 950;
      });
      await page.getByRole('button', { name: 'Mark time', exact: true }).tap();
    }
    fields.id = await page.locator('[data-compose] [name=id]').inputValue();
    await page.locator('#lc-text').fill(brief);
    await page.getByRole('button', { name: 'Save and ask · Scoped YOLO' }).click();
    await page.getByText('Observation saved. Team queued.', { exact: false }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  const route = await post(path, fields);
  const saved = store.canvasNote(project, fields.id);
  assert.equal(saved.revision_id, revisionId);
  assert.ok(saved.body.endsWith(brief));
  assert.equal(saved.position_ms, interactive ? null : 950);
  if (interactive) {
    assert.equal(saved.filmOutcome.action, 'Follow the echo');
    assert.equal(saved.filmOutcome.trigger, 'button');
    assert.equal((await send(path, { ...fields, route: undefined, manifest: undefined })).status, 409);
  }
  const done = await finish(route.split('/').at(-1));
  assert.equal(done.tasks[0].specialist, interactive ? 'Playable Film Assembly Specialist' : 'Cinematics & Editorial Lead');
  assert.equal(done.releaseObservation.observation, brief);
  if (!page) return;
  await page.goto(origin + path + '?note=' + fields.id);
  assert.ok((await page.locator('blockquote').first().innerText()).includes(brief));
  if (interactive) {
    await page.getByRole('link', { name: 'Review outcome', exact: true }).first().click();
    const outcome = base + '/revisions/' + revisionId + '/outcomes?note=' + fields.id;
    assert.ok((await (await send(outcome)).text()).includes(brief));
  } else {
    await page.waitForFunction(() => Math.round(document.querySelector('video.review-video').currentTime * 1000) === 950);
    const edit = base + '/content?note=' + fields.id;
    assert.ok((await page.locator('[data-posts]').getByRole('link', { name: 'Revise this moment' }).evaluateAll(links =>
      links.map(link => link.getAttribute('href')))).includes(edit));
    assert.equal((await send(edit)).status, 200);
  }
}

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

export async function runFilmCheck({ project, store, root, followup, post, step, interactive, page, origin, first = false, diagnostic }) {
  const id = followup.split('/').at(-1);
  const before = store.workbench.details(project, id).retests;
  const { checkId, reference } = first ? store.workbench.firstReview(project, id) : store.workbench.repeatReview(project, id);
  const ms = first ? 750 : 1125;
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
    agentIds: [specialistConsultant.id, studioLead.id, ...(interactive ? [browserQaSpecialist.id] : [])],
    actions: interactive ? ['plan', 'test'] : ['plan'] });
  const actionToRepeat = interactive ? 'Choose the echo path.' : 'Play through the cut.';
  const location = await post(followup + (first ? '/first-review' : '/repeat-review'), { scopeId, requestId: randomUUID(),
    ...(first ? { revisionId: reference.revisionId, detail: 'The final bell' } : { checkId }), actionToRepeat,
    observation: 'I want to hear where the sound ends.' });
  const mission = path => store.missions.details(project, path.split('/').at(-1));
  const draft = mission(location);
  assert.equal(draft.workbenchFinding.finding_id, id);
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.canvasReference, reference);
  assert.equal(draft.canvasReference.view?.ms, interactive ? undefined : ms);
  assert.deepEqual(draft.tasks.map(task => task.specialist), ['Cinematics & Editorial Lead', 'Editor',
    interactive ? 'Playability Specialist' : 'Sound Effects Designer', 'Main Studio Agent']);
  await post(location + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  for (let i = 0; i < draft.tasks.length * 2; i++) await step();
  const proposal = mission(location).tasks.at(-1);
  assert.equal(proposal.run_state, 'completed', proposal.answer);
  if (diagnostic) for (const task of mission(location).tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    diagnostic(task.specialist + ' · ' + task.answer);
  }
  const next = mission(await post(location + '/tasks/' + proposal.id + '/proposal', { option: '1' }));
  assert.equal(next.state, 'draft');
  for (const text of [next.goal, next.tasks[0].instructions]) {
    assert.ok(text.includes(actionToRepeat) && (diagnostic
      ? store.workbench.firstReview(project, id).changes.some(change => text.includes(change))
      : text.includes('Use a lower volume.')));
  }
  if (first) assert.ok(next.goal.includes('The final bell'));
  assert.equal(next.workbenchFinding.finding_id, id);
  assert.equal(next.tasks[0].specialist, draft.tasks[2].specialist);
  assert.deepEqual(next.canvasReference, reference);
  const base = '/studio/projects/' + project;
  const trial = base + '/canvas?check=' + next.id;
  const fields = { scopeId, requestId: randomUUID(), intent: 'observe',
    observed: 'The sound carries through the cut.', changed: diagnostic ? 'I need another pass to judge the difference.' : 'At a lower level I can still hear it.' };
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
      await panel.getByText('Replay the saved browser test', { exact: true }).click();
      const replay = { scopeId, requestId: await panel.locator('details [data-trial] [name=requestId]').inputValue(), intent: 'replay' };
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
      await page.waitForFunction(time => document.querySelector('video')?.currentTime === time, ms / 1000);
      await page.locator('video').evaluate(v => {
        v.addEventListener('seeking', () => { v.dataset.firstSeek = v.currentTime; }, { once: true });
      });
      await page.getByRole('button', { name: 'Replay around ' + (ms / 1000).toFixed(3) + ' s' }).tap();
      await page.waitForFunction(() => document.querySelector('video').dataset.firstSeek);
      const start = await page.locator('video').evaluate(v => { v.pause(); return +v.dataset.firstSeek; });
      const target = Math.max(0, ms / 1000 - 1);
      assert.ok(start >= target && start < target + .175, String(start));
    }
    const form = panel.locator('form').filter({ has: page.locator('[name=observed]') });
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
  assert.equal(returned.canvasReference.view.ms, interactive ? null : ms);
  assert.ok(returned.goal.includes(fields.observed) && returned.goal.includes(fields.changed));
  assert.ok(returned.canvasQuestion.source.body.includes(actionToRepeat));
  await post(review + '/authorize', { mode: 'mission', reviewed: returned.reviewKey });
  for (let i = 0; i < 8; i++) await step();
  assert.equal(mission(review).complete, true);
  assert.deepEqual(store.workbench.details(project, id).retests, before);
  if (!first) assert.equal(before.length, 0);
  return { trial, observation: returned.id };
}
