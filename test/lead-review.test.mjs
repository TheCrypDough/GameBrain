import { reviewSkillAdvice, roleSkill } from '../src/role-skills.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ffmpegSpecialist } from '../src/film-runner.mjs';
import { departmentAdvice, experimentCheck, experimentDelegation, experimentHandoff, experimentRevision, experimentSpecialist, leadProposal, leadReviewTeam, roundtableTeam, studioLead } from '../src/lead-review.mjs';
import { createLibraryFiles, libraryReferenceLoader } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaRunner } from '../src/ollama-runner.mjs';
import { createPortableEngineRunner, portableSpecialist } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { replayPractice, replayLimit } from '../src/replay-coach.mjs';
import { specialistConsultant, specialistTeams } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('an experiment needs two distinct complete suggestions from the two planning specialists', () => {
  const team = { replies: ['lead', 'editor', 'sound'].map(roleId => ({ roleId })) };
  const assignments = ['sound', 'editor'].map((roleId, number) => ({ roleId, name: roleId, number, actions: ['plan'] }));
  const reference = { repeat: 'Play it twice.', medium: 'film' };
  const checks = experimentCheck('film');
  assert.throws(() => checks.read('{"check":"Listen to the new echo."}'), /available checks/u);
  assert.throws(() => experimentRevision(assignments.slice(1), team, reference), /both planning specialists/u);
  assert.throws(() => experimentRevision(assignments, team, reference), /original check/u);
  const check = checks.format.properties.check.enum[0];
  team.replies[2].body = checks.read(JSON.stringify({ check })).answer;
  const { proposal } = experimentRevision(assignments, team, reference);
  const reply = { recheck: { action: 'Play it twice.', watchFor: 'Does the sound linger?', tradeoff: 'One speaker.' },
    revise: { change: 'Hold the last shot.', watchFor: 'Count the milliseconds.', tradeoff: 'A slower ending.' },
    recommendation: 2, rationale: 'Check the pace.', tasks: [{ action: 'render' }] };
  for (const change of ['PLAY IT TWICE!', 'Test the nex', '', '...']) {
    assert.throws(() => proposal(JSON.stringify({ ...reply, revise: { ...reply.revise, change } })), /one change/u);
  }
  const report = proposal(JSON.stringify(reply));
  const timed = experimentRevision(assignments, team, { ...reference, view: { source: 'preview', ms: 750 } });
  for (const time of ['0.750 s', '750ms', '0,75 seconds', '.75s', '0:00.750', '0.750']) {
    assert.throws(() => timed.proposal(JSON.stringify({ ...reply, revise: { ...reply.revise,
      change: 'Move the sound to ' + time + '.' } })), /Omit timestamps/u);
  }
  assert.ok(timed.proposal(JSON.stringify({ ...reply, revise: { ...reply.revise, change: 'Test a 120 ms delay.' } })).answer);
  const retry = timed.retry(JSON.stringify({ ...reply, revise: { ...reply.revise, tradeoff: 'This ensures clarity.' } }));
  assert.equal(retry.edits[0].change, reply.revise.change);
  const recovered = retry.read('{"edit":1,"recommendation":2}').data.leadProposal;
  assert.equal(recovered.prepared, true);
  assert.ok(recovered.options[1].goal.includes(reply.revise.change));
  assert.equal(recovered.options[0].tasks[0].instructions, check);
  assert.ok(!JSON.stringify(recovered).includes('ensures'));
  assert.throws(() => retry.read('{"edit":0,"recommendation":1}'));
  assert.throws(() => retry.read('{"edit":1,"recommendation":3}'));
  for (const bad of ['{"revise":', '{"revise":{"change":"Move it to 750 ms."}}', '{"revise":{"change":"We heard the cue."}}',
    '{"revise":{"change":"Move the cue, ensuring it is heard."}}']) {
    const repair = timed.retry(bad);
    assert.equal(repair.edits.length, 2);
    assert.doesNotMatch(JSON.stringify(repair.edits), /750|heard/u);
    assert.ok(repair.read('{"edit":2,"recommendation":1}').data.leadProposal.prepared);
  }
  for (const tradeoff of ['This could distract but it ensures everyone hears it.', 'We verified the cue.', 'This will improve the mix.',
    'The pause might feel slow, but this is necessary for a smoother transition.']) {
    assert.throws(() => timed.proposal(JSON.stringify({ ...reply, revise: { ...reply.revise, tradeoff } })), /Never promise/u);
  }
  assert.equal(report.data.leadProposal.rationale, 'Play both cuts at the same volume, then mute them. Does your preference depend on the sound?');
  assert.equal(report.data.leadProposal.options[0].tasks[0].instructions, check);
  assert.equal(report.data.leadProposal.options[1].tasks[0].instructions, 'Use the same check · ' + check);
  assert.deepEqual(report.data.leadProposal.options.map(option => option.tasks.map(task => [task.specialist, task.action])),
    [[['sound', 'plan']], [['editor', 'plan']]]);
});

test('the department selects game edits that keep the player’s input rhythm fixed', () => {
  const ref = { medium: 'game', repeat: 'Repeat the same inputs at the same pace.' };
  const maker = experimentSpecialist(ref);
  const assignments = ['maker', 'reviewer'].map((roleId, number) => ({ roleId, name: roleId, number, actions: ['plan'] }));
  const team = { replies: [{}, { roleId: 'maker' }, { roleId: 'reviewer', body: experimentCheck('game').format.properties.check.enum[0] }] };
  const lead = experimentRevision(assignments, team, ref);
  const answer = change => JSON.stringify({ revise: { change, tradeoff: 'The response might be harder to count.' }, recommendation: 2 });
  for (const change of ['Increase the duration between taps.', 'Tap twice more slowly.', 'Wait longer between two clicks.', 'Change the input rate.']) {
    assert.throws(() => maker.read(answer(change)));
    assert.throws(() => lead.proposal(answer(change)));
    for (const writer of [maker, lead]) {
      const retry = writer.retry(answer(change));
      assert.ok(!retry.edits.some(item => item.change === change));
      assert.ok(retry.read('{"edit":1,"recommendation":2}').answer);
    }
  }
  const feedback = answer('Increase the duration of the response after each tap.');
  assert.ok(maker.read(feedback).answer);
  assert.ok(lead.proposal(feedback).answer);
});

test('a returning film crew keeps each assignment, the first edit and the last independent check', () => {
  const roles = ['film-director', 'editor', 'gameplay-designer', 'playability-specialist'];
  const reference = { returningRoles: roles, medium: 'branching', repeat: 'Wait without choosing.', view: { ms: null } };
  const lead = experimentDelegation(roles, reference.medium);
  const plan = lead.read(JSON.stringify({ focus: lead.format.properties.focus.enum[0] }));
  assert.deepEqual(plan.data.delegation.map(job => job.id), roles);
  assert.match(plan.data.delegation[1].assignment, /Editor.*Gameplay Designer/u);
  assert.match(plan.data.delegation[2].assignment, /Gameplay Designer.*Playability Specialist/u);
  assert.throws(() => experimentDelegation([...roles, roles[0]], reference.medium));
  const handoff = experimentHandoff(reference);
  const risk = 'The change might make waiting look like an error.';
  const isolate = handoff.format.properties.isolate.enum[0];
  assert.match(isolate, /saved path/u);
  assert.throws(() => handoff.read(JSON.stringify({ risk, isolate: 'Wait once, then choose at the last moment on a second pass.' })), /same path/);
  const explicit = experimentHandoff({ ...reference, repeat: 'Choose “Go” again.' });
  assert.throws(() => explicit.read(JSON.stringify({ risk, isolate: 'Let the timer run out instead.' })), /same path/);
  const reply = handoff.read(JSON.stringify({ risk, isolate }));
  assert.equal(reply.answer, risk + '\n' + isolate);
  for (const bad of [{ risk: 'I saw how it might play out.' }, { risk: 'This will fix the choice.' },
    { isolate: risk }, { isolate: 'I watched that scene.' }, { author: 'Producer' }, { isolate: 'unfinished' }]) {
    assert.throws(() => handoff.read(JSON.stringify({ risk, isolate, ...bad })));
  }
  const game = experimentHandoff({ medium: 'game', view: { ms: null } });
  assert.throws(() => game.read(JSON.stringify({ risk, isolate: 'Tap faster on the next run.' })));
  const marked = experimentHandoff({ medium: 'film', view: { ms: 1250 } });
  assert.throws(() => marked.read(JSON.stringify({ risk, isolate: 'Listen at 1.250 s.' })));
  const assignments = roles.map((roleId, number) => ({ roleId, number, name: roleId, actions: ['plan'] })).reverse();
  const answers = roles.map(roleId => ({ roleId, body: reply.answer }));
  const revise = { change: 'Hold the last image.', tradeoff: 'The pause could slow the ending.' };
  answers[0].replayEdit = revise;
  answers.at(-1).body = experimentCheck('branching', reference).format.properties.check.enum[0];
  const team = { replies: [{ roleId: 'cinematics-editorial-lead' }, ...answers] };
  const proposal = experimentRevision(assignments, team, reference).proposal(JSON.stringify({ revise, recommendation: 2 }));
  const [keep, edit] = proposal.data.leadProposal.options;
  assert.equal(edit.tasks[0].roleId, roles[0]);
  assert.equal(keep.tasks[0].roleId, roles.at(-1));
  assert.equal(keep.tasks[0].instructions, answers.at(-1).body);
  assert.throws(() => experimentRevision(assignments.slice(1), team, reference));
  assert.throws(() => experimentRevision(assignments, team, { ...reference, returningRoles: roles.toReversed() }));
  assert.throws(() => experimentRevision(assignments, { replies: team.replies.toSpliced(2, 1) }, reference));
});

test('the department selects a focus and the first specialist owns a proposal, never a claim of proof', () => {
  const crew = ['editor', 'sound-effects-designer'];
  const plan = experimentDelegation(crew, 'film');
  assert.throws(() => plan.read('{"focus":"The sound starts at the mark."}'));
  assert.throws(() => experimentDelegation(crew.slice(0, 1), 'game'));
  for (const focus of plan.format.properties.focus.enum) {
    const { delegation } = plan.read(JSON.stringify({ focus })).data;
    assert.deepEqual(delegation.map(job => job.id), crew);
    assert.ok(delegation.every(job => job.assignment.includes(focus)));
    assert.notEqual(delegation[0].assignment, delegation[1].assignment);
  }
  const maker = experimentSpecialist({ repeat: 'Listen again.', medium: 'film', view: { ms: 750 } });
  const propose = (change, tradeoff = 'The beat might feel rushed.') => JSON.stringify({ revise: { change, tradeoff } });
  const change = 'Bring the echo forward slightly.';
  const response = maker.read(propose(change));
  assert.equal(response.data.replayEdit.prepared, false);
  assert.deepEqual(maker.read(propose('Propose one edit on a copy · ' + change)), response);
  assert.ok(response.answer.includes(change));
  for (const bad of ['I heard the cue.', 'Listen again.', 'Move the cue to 750 ms.',
    'We saw the picture change.', 'Use the new icon. This makes the count obvious.']) {
    assert.throws(() => maker.read(propose(bad)));
    const retry = maker.retry(propose(bad));
    assert.ok(!JSON.stringify(retry.edits).includes(bad));
    assert.throws(() => retry.read('{"edit":0}'));
    assert.equal(retry.read('{"edit":1}').data.replayEdit.prepared, true);
  }
  const retry = maker.retry(propose(change, 'This guarantees clarity.'));
  assert.ok(!retry.format.properties.recommendation);
  const saved = retry.read('{"edit":1}');
  assert.equal(saved.data.replayEdit.change, change);
  assert.match(saved.answer, /pick from Studio/u);
  assert.doesNotMatch(saved.answer, /guarantees/u);
});

test('the specialist can only assign a guided replay supported by this version', () => {
  const assignments = ['maker', 'reviewer'].map((roleId, number) => ({ roleId, name: roleId, number, actions: ['plan'] }));
  const game = { medium: 'game', view: { source: 'web' }, tests: [{ outcome: 'passed' }] };
  const film = { medium: 'film', view: { source: 'preview' } };
  const paths = { medium: 'branching', playable: true, view: { source: 'web' } };
  const examples = [
    [{ ...game, gameCheck: 'text' }, game, /browser matched the text/u],
    [{ ...game, gameCheck: 'stopped', tests: [{ outcome: 'failed' }] }, game, /browser stopped/u],
    [{ ...film, render: { cues: [{ kind: 'music', atMs: 100 }] } }, { ...film, render: { cues: [] } }, /render settings/u],
    [{ ...paths, render: { summary: '1 picture clip' } }, paths, /saved path/u]
  ];
  for (const [reference, missing, explanation] of examples) {
    const { medium } = reference;
    const checker = experimentCheck(medium, reference);
    const [check, ...standard] = checker.format.properties.check.enum;
    const response = JSON.stringify({ check });
    const body = checker.read(response).answer;
    const team = { replies: [{}, { roleId: 'maker' }, { roleId: 'reviewer', body }] };
    assert.deepEqual(standard, experimentCheck(medium).format.properties.check.enum);
    assert.throws(() => experimentCheck(medium, missing).read(response), /available checks/u);
    assert.throws(() => experimentRevision(assignments, team, missing), /original check/u);
    assert.match(replayLimit(reference), explanation);
    const practice = replayPractice(reference, body);
    const plan = experimentRevision(assignments, team, { ...reference, repeat: 'Try again.' });
    for (const [recommendation, rationale] of [[1, practice.repeat], [2, practice.compare]]) {
      const proposal = plan.retry('').read(JSON.stringify({ edit: 1, recommendation })).data.leadProposal;
      assert.equal(proposal.rationale, rationale);
      assert.equal(proposal.options[0].tasks[0].instructions, body);
    }
    assert.ok(practice.first[1] && practice.second[1] && practice.hint);
    assert.ok(!JSON.stringify(practice).includes('atMs'));
  }
});

test('the lead explains the actual observation method without repeating a claim about the result', () => {
  const assignments = ['maker', 'reviewer'].map((roleId, i) => ({ roleId, name: roleId, number: i + 1, actions: ['plan'] }));
  const lessons = new Set();
  for (const medium of ['game', 'film', 'branching', 'other']) {
    const check = experimentCheck(medium);
    for (const body of check.format.properties.check.enum) {
      const practice = replayPractice({ medium }, body);
      assert.ok(practice.first[1] && practice.second[1] && practice.hint);
      const team = { replies: [{ roleId: 'lead' }, { roleId: 'maker' }, { roleId: 'reviewer', body }] };
      const plan = experimentRevision(assignments, team, { repeat: 'Repeat under the same conditions.', medium });
      assert.ok(!plan.format.properties.rationale);
      const retry = plan.retry('');
      for (const edit of retry.format.properties.edit.enum) {
        const saved = retry.read(JSON.stringify({ edit, recommendation: 1 })).data.leadProposal;
        assert.equal(saved.options[0].tasks[0].instructions, body);
        assert.equal(saved.options[1].tasks[0].specialist, 'maker');
      }
      for (const recommendation of [1, 2]) {
        const result = plan.proposal(JSON.stringify({ recommendation, rationale: 'We heard it improve.',
          revise: { change: 'Delay the cue.', tradeoff: 'It might feel slower.' } }));
        const saved = result.data.leadProposal;
        assert.equal(saved.recommendation, recommendation);
        assert.ok(saved.rationale && result.answer.includes(saved.rationale));
        assert.ok(!JSON.stringify(result).includes('We heard it improve.'));
        assert.equal(saved.options[0].tasks[0].instructions, body);
        assert.ok(!lessons.has(saved.rationale));
        lessons.add(saved.rationale);
      }
    }
  }
  assert.equal(lessons.size, 22);
});

test('studio leads turn a Canvas brief into scoped proposals and a separate draft', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-lead-review-')));
  const database = join(workspace, 'studio.sqlite');
  const store = openStudio(database);
  const libraryFiles = createLibraryFiles({ sourceDirectory: workspace, storageDirectory: join(workspace, 'library') });
  const accessKey = 'studio-lead-review-fixture';
  const model = 'lead-review-fixture:7b';
  const team = leadReviewTeam.map(role => role.id);
  const [producer] = team;
  const qa = 'fixture-qa';
  const modelRequests = [];
  const dispatched = [];
  const modelServer = createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/tags') {
      return response.end(JSON.stringify({ models: [{ name: model, size: 1, digest: 'b'.repeat(64) }] }));
    }
    if (request.url === '/api/show') {
      request.resume();
      return response.end(JSON.stringify({ details: { format: 'gguf' }, capabilities: ['completion'] }));
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const chat = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    modelRequests.push(chat);
    let content = modelRequests.length === 1 ? 'Use a one-room relay test.' : 'Preserve the starlight mystery.';
    const intake = JSON.parse(chat.messages[1].content);
    if (intake.roundtable) content = `Review from ${chat.messages[0].content.split(' in GameBrain.', 1)[0]}.`;
    if (intake.eligibleSpecialists) {
      content = JSON.stringify({ report: content, nominee: intake.eligibleSpecialists.find(entry => entry.id === 'gdd-specialist')?.id ?? '' });
    } else if (intake.assignments) {
      const { assignments } = intake;
      const task = (agentId, action, instructions) => ({ assignment: assignments.find(entry => entry.agentId === agentId).number, action, instructions });
      if (assignments.some(entry => entry.agentId === portableSpecialist.id)) {
        const build = { ...task(portableSpecialist.id, 'build', 'Package the checked relay for review.'),
          commands: ['unreviewed-model-command'] };
        content = JSON.stringify({ recommendation: 1, rationale: 'A smoke test gives the build more evidence.', options: [
          { title: 'Test and package the relay', goal: 'Produce a relay package with test evidence.', tradeoff: 'Run the test first.',
            tasks: [task(portableSpecialist.id, 'test', 'Verify the relay output.'), build] },
          { title: 'Package the relay alone', goal: 'Produce a relay package.', tradeoff: 'Skip the smoke test.', tasks: [build] }
        ] });
      } else {
        content = JSON.stringify({ recommendation: 1, rationale: 'Test the relay early before dressing the room.', options: [
          { title: 'Test the station relay', goal: 'The input correctly restores the relay.', tradeoff: 'Fast feedback before art.',
            tasks: [task(qa, 'test', 'Verify the correct input and wrong input outcomes.')] },
          { title: 'Plan the starlight mystery', goal: 'Document two ways to reveal the room.', tradeoff: 'More time for atmosphere.',
            tasks: intake.roundtable ? [
              task(producer, 'plan', 'Outline the opening sequence.'),
              task(specialistConsultant.id, 'plan', 'Write the opening beat and its acceptance check.')
            ] : [task(producer, 'plan', 'Write the opening beat and its acceptance check.')] }
        ] });
      }
    } else if (intake.missionGoal) {
      if (!chat.messages[0].content.includes('Use at most 80 words.')) {
        return response.end(JSON.stringify({ done: true, done_reason: 'length',
          message: { role: 'assistant', content: 'Incomplete part of the deliverable' } }));
      }
      content = 'Opening beat: tune the radio until the relay pulses. Check that a first-time player can explain the signal.';
    }
    response.end(JSON.stringify({ done: true, done_reason: 'stop', message: { role: 'assistant', content } }));
  }).listen(0, '127.0.0.1');
  await once(modelServer, 'listening');
  let at = Date.now();
  const ollama = createOllamaRunner({ jobs: store.ollamaJobs, model, clock: () => at,
    address: `http://127.0.0.1:${modelServer.address().port}`, loadReference: libraryReferenceLoader(store.library, libraryFiles) });
  const outputRoot = join(workspace, 'outputs');
  const portableEngine = createPortableEngineRunner({ jobs: store.portableEngines, outputRoot, clock: () => at,
    tools: new Map([['node', process.execPath]]) });
  const runner = createProductionRunner({ openBot: {
    async listAgents() { return [{ id: qa, name: 'QA Lead', actions: ['test'] }, { id: 'unscoped', name: 'Unscoped' }]; },
    async queue(request) { dispatched.push(request); return { deliveryId: 'fixture-qa-job', status: 'queued' }; }
  }, localText: ollama, portableEngine, ffmpeg: { async ready() { return true; }, async stop() {} } });
  const studio = createStudioServer({ store, runner, accessKey, libraryFiles }).listen(0, '127.0.0.1');
  await once(studio, 'listening');
  t.after(async () => {
    await new Promise(resolve => studio.close(resolve));
    await runner.stop();
    await new Promise(resolve => modelServer.close(resolve));
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${studio.address().port}`;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
    headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const { missions } = store;
  const projectFields = { title: 'Star Station', description: 'A quiet puzzle prototype.', media: 'game', creator: 'GameBrain' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const past = 'Earlier direction: give the station an analog radio.';
  store.postBrief(project, { id: randomUUID(), brief: past });
  store.postBrief(other, { id: randomUUID(), brief: 'Private direction from another project.' });
  const brief = 'Fix the starlight relay with a quiet one-room player loop.';
  const briefId = store.postBrief(project, { id: randomUUID(), brief });
  store.postBrief(project, { id: randomUUID(), brief: 'Later direction that should stay out of this review.' });
  const base = `/studio/projects/${project}`;
  const decisionsPath = base + '/decisions';
  const originalDecision = { id: randomUUID(), title: 'Opening camera', outcome: 'accepted',
    direction: 'Keep the wide fixed camera as the player tunes the relay.', rationale: 'The operator should see the entire quiet station.' };
  const rejectedDecision = { id: randomUUID(), title: 'Combat interruptions', outcome: 'rejected',
    direction: 'Trigger a fight every time the radio is retuned.', rationale: 'The loop depends on uninterrupted listening.' };
  assert.equal((await fetch(origin + decisionsPath, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
  assert.equal(await post(decisionsPath, originalDecision), `${decisionsPath}#decision-${originalDecision.id}`);
  assert.equal(await post(decisionsPath, originalDecision), `${decisionsPath}#decision-${originalDecision.id}`);
  assert.equal((await send(decisionsPath, { ...originalDecision, outcome: 'rejected' })).status, 409);
  await post(decisionsPath, rejectedDecision);
  const savedDecisions = store.projectDecisions.context(project);
  assert.deepEqual(savedDecisions, [rejectedDecision, originalDecision]);
  await post(`/studio/projects/${other}/decisions`, { ...originalDecision, id: randomUUID(), direction: 'Private camera from another project.' });
  assert.equal((await send(`/studio/projects/${other}/decisions`, { ...originalDecision, id: randomUUID(), supersedes: originalDecision.id })).status, 404);
  const design = { fantasy: 'Repair a deserted station.', loop: 'Tune the relay until it locks.', playtest: 'Observe the station light after tuning.' };
  await post(base + '/game-design', { ...design, previous: '0' });
  const productionGuide = 'List one dependency that can change the next milestone.';
  await writeFile(join(workspace, 'checklist.md'), productionGuide);
  const [asset, version] = (await post('/studio/library/assets', { file: 'checklist.md', title: 'Production checklist', label: 'Review' })).split('#version-');
  await post(`${asset}/versions/${version}/pin`, { projectId: project });
  await post(`${base}/team/producer-coordinator/guides`, { versionId: version, operation: 'add' });
  const reviewRoute = `${base}/missions/lead-review`;
  const testScope = { workspace, mode: 'mission', agentIds: [...team, qa, ffmpegSpecialist.id, portableSpecialist.id],
    actions: ['plan', 'test', 'render', 'build'] };
  const roundtableScope = { ...testScope, agentIds: [...testScope.agentIds, specialistConsultant.id] };
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  assert.equal((await send(reviewRoute, { briefId })).status, 409);
  assert.equal((await send(`/studio/projects/${other}/missions/lead-review`, { briefId })).status, 404);
  missions.saveScope(project, testScope);
  assert.match(await (await send(base)).text(), /Ask studio leads/u);
  assert.equal((await send(reviewRoute, { briefId, group: 'roundtable' })).status, 409);
  const reviewPath = await post(reviewRoute, { briefId });
  const reviewId = reviewPath.split('/').at(-1);
  const review = missions.details(project, reviewId);
  assert.deepEqual(review.tasks.map(task => task.agent_id), team);
  const leadTask = review.tasks.at(-1).id;
  const proposalPath = `${reviewPath}/tasks/${leadTask}/proposal`;
  assert.equal((await send(proposalPath, { option: '0' })).status, 404);
  assert.equal((await send(`${reviewPath}/tasks/${leadTask}/remove`, {})).status, 409);
  assert.equal(await worker.tick(), false);
  await post(`${reviewPath}/authorize`, { mode: 'mission', reviewed: review.reviewKey });
  for (let index = 0; index < 6; index++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  assert.equal(missions.details(project, reviewId).complete, true);
  assert.equal(modelRequests.length, 3);
  const intake = JSON.parse(modelRequests[2].messages[1].content);
  assert.equal(intake.brief, brief);
  assert.equal(intake.project.media, 'game');
  assert.equal(intake.gameDesign.version, 1);
  assert.equal(intake.gameDesign.design.loop, design.loop);
  assert.deepEqual(intake.projectDecisions, savedDecisions);
  assert.deepEqual(intake.reports, [
    { specialist: 'Producer', report: 'Use a one-room relay test.' },
    { specialist: 'Creative Director', report: 'Preserve the starlight mystery.' }
  ]);
  assert.ok(!intake.assignments.some(item => [studioLead.id, ffmpegSpecialist.id, portableSpecialist.id, 'unscoped'].includes(item.agentId)));
  assert.ok(!JSON.stringify(modelRequests).includes(workspace));
  assert.equal(modelRequests[2].tools, undefined);
  const discussion = id => base + '/team-discussion?panel=brief.' + id + '&meeting=' + id;
  const leads = await (await send(discussion(reviewId))).json();
  assert.match(leads.result, /Main Studio Agent recommends/u);
  assert.match(leads.form, /Use a one-room relay test.*Preserve the starlight mystery/su);
  assert.doesNotMatch(leads.form, /Draft question for approval/u);
  assert.equal((await send(discussion(reviewId).replace(project, other))).status, 404);
  assert.match(await (await send(base)).text(), /Compare mission options[\s\S]*Test the station relay/u);

  missions.saveScope(project, roundtableScope);
  const roundtablePath = await post(reviewRoute, { briefId, group: 'roundtable' });
  const roundtableId = roundtablePath.split('/').at(-1);
  const roundtable = missions.details(project, roundtableId);
  const replacement = { ...originalDecision, id: randomUUID(), supersedes: originalDecision.id,
    direction: 'Switch to a close shot once the signal locks.', rationale: 'The lock needs an unmistakable visual beat.' };
  await post(decisionsPath, replacement);
  assert.equal((await send(decisionsPath, { ...replacement, id: randomUUID() })).status, 409);
  const currentDecisions = store.projectDecisions.context(project);
  assert.deepEqual(currentDecisions.map(decision => decision.id), [replacement.id, rejectedDecision.id]);
  const decisionsHtml = await (await send(decisionsPath)).text();
  assert.match(decisionsHtml, /Switch to a close shot[\s\S]*Rejected[\s\S]*wide fixed camera[\s\S]*Superseded/u);
  await post(base + '/game-design', { ...design, previous: '1', loop: 'Use a handheld beacon instead of the relay dial.' });
  const expectedHeads = specialistTeams.map(department => department.lead.name);
  const participants = roundtable.tasks.map(task => task.specialist);
  assert.deepEqual(participants, ['Producer', 'Creative Director', ...expectedHeads, 'Project Lead', 'Main Studio Agent']);
  assert.equal(await worker.tick(), false);
  await post(`${roundtablePath}/authorize`, { mode: 'mission', reviewed: roundtable.reviewKey });
  for (let index = 0; index < roundtableTeam.length * 2; index++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  assert.equal(missions.details(project, roundtableId).complete, true);
  const roundtableRequests = modelRequests.slice(3);
  const packets = roundtableRequests.map(chat => JSON.parse(chat.messages[1].content));
  assert.equal(packets.length, roundtableTeam.length);
  for (const [i, seat] of roundtableTeam.entries()) {
    const role = seat.roleId ?? seat.guideRoleId;
    const skill=roleSkill(role),advice=reviewSkillAdvice(skill.pin, role, 'concept');
    const prompt=roundtableRequests[i].messages[0].content;
    assert.ok(advice && prompt.includes(advice),role);
    assert.equal(prompt.includes(skill.steps[0]),false,role);
    assert.match(prompt,/creative planning review/);
  }
  assert.ok(packets.every(packet => packet.brief === brief && packet.ownerContext.length === 1 && packet.ownerContext[0] === past));
  assert.ok(packets.every(packet => packet.gameDesign?.version === 1 && packet.gameDesign.design.loop === design.loop));
  assert.ok(packets.every(packet => JSON.stringify(packet.projectDecisions) === JSON.stringify(savedDecisions)));
  assert.ok(packets.slice(0, -2).every(packet => packet.reports.length === 0));
  assert.deepEqual(packets[0].guides, [{ title: 'Production checklist', version: 'Review', text: productionGuide }]);
  assert.ok(packets.slice(1).every(packet => !packet.guides));
  assert.deepEqual(packets.at(-2).reports.map(report => report.specialist), participants.slice(0, -2));
  assert.deepEqual(packets.at(-1).reports.map(report => report.specialist), participants.slice(0, -1));
  const nominees = packets.at(-1).assignments.filter(assignment => assignment.agentId === specialistConsultant.id);
  assert.deepEqual(nominees.map(assignment => [assignment.roleId, assignment.actions]), [['gdd-specialist', ['plan']]]);
  const fullCanvas = await (await send(base)).text();
  assert.match(fullCanvas, /Convene project roundtable/u);
  assert.match(fullCanvas, /Review from Engineering Lead\./u);
  assert.match(fullCanvas, /Compare mission options/u);
  const roundtableProposal = `${roundtablePath}/tasks/${roundtable.tasks.at(-1).id}/proposal`;
  const crew = await (await send(discussion(roundtableId))).json();
  const latestSteps = (await (await send(base + '/canvas/feed')).json()).firstSteps;
  assert.ok(latestSteps.includes('Later direction') && !latestSteps.includes(roundtableId));
  assert.equal(missions.briefMeeting(project, null, briefId).id, roundtableId);
  assert.equal(crew.active, false);
  assert.match(crew.form, /Question for Producer.*Question for Creative Director.*Question for Engineering Lead.*Question for Project Lead/su);
  assert.match(crew.result, /Project Lead/u);
  assert.ok((await (await send(base + '?team=brief.' + reviewId)).text()).includes('Studio lead review'));
  const reply = { intent: 'follow-up', team: 'brief.' + roundtableId, requestId: randomUUID(), scopeId: missions.scope(project).id,
    meetingId: roundtableId, replyId: roundtable.tasks[0].id, question: 'Which dependency would you check first?' };
  assert.equal((await send(base + '/team-discussion', { ...reply, replyId: review.tasks[0].id })).status, 409);
  const producerFollowUp = await post(base + '/team-discussion', reply);
  const [follow] = missions.projectFollowUps(project, roundtableId);
  assert.equal(follow.specialist, 'Producer');
  assert.equal(follow.state, 'draft');
  assert.ok((await (await send(producerFollowUp)).text()).includes('?team=brief.' + roundtableId + '#project-team'));
  assert.equal(missions.projectFollowUps(project, reviewId).length, 0);
  assert.equal((await (await send(discussion(reviewId))).json()).form.includes('Engineering Lead'), false);
  missions.saveScope(project, testScope);
  assert.equal((await send(roundtableProposal, { option: '1' })).status, 409);
  missions.saveScope(project, roundtableScope);
  const roundtableDraftPath = await post(roundtableProposal, { option: '1' });
  const roundtableDraftId = roundtableDraftPath.split('/').at(-1);
  const roundtableDraft = missions.details(project, roundtableDraftId);
  assert.ok((await (await send(discussion(roundtableId))).json()).result.includes(roundtableDraftPath));
  assert.equal(roundtableDraft.gameDesignVersion, 1);
  assert.deepEqual(roundtableDraft.projectDecisions, savedDecisions);
  assert.equal(JSON.parse(roundtableDraft.tasks[1].input).specialistWork.gameDesign.version, 1);
  assert.equal(roundtableDraft.state, 'draft');
  assert.equal(roundtableDraft.proposal.mission_id, roundtableId);
  assert.equal(roundtableDraft.tasks[1].specialist, 'GDD Specialist');
  assert.equal(JSON.parse(roundtableDraft.tasks[1].input).specialistWork.roleId, 'gdd-specialist');
  assert.equal(await worker.tick(), false);
  await post(`${roundtableDraftPath}/authorize`, { mode: 'mission', reviewed: roundtableDraft.reviewKey });
  for (const task of roundtableDraft.tasks) {
    assert.equal(await worker.tick(), true, task.specialist);
    await runner.stop();
    at += 4000;
    assert.equal(await worker.tick(), true, task.specialist);
    at += 4000;
  }
  const namedJob = modelRequests.at(-1);
  const work = JSON.parse(namedJob.messages[1].content);
  assert.match(namedJob.messages[0].content, /GDD Specialist/u);
  assert.equal(work.canvasBrief, brief);
  assert.equal(work.missionGoal, 'Document two ways to reveal the room.');
  assert.equal(work.priorHandoff, 'Preserve the starlight mystery.');
  assert.deepEqual(work.projectDecisions, savedDecisions);
  assert.match(await (await send(base)).text(), /Opening beat: tune the radio/u);
  assert.equal(namedJob.tools, undefined);
  assert.ok(!JSON.stringify(namedJob).includes(workspace));
  assert.equal(modelRequests.filter(chat => JSON.parse(chat.messages[1].content).missionGoal).length, 2);

  const manual = await post(`${base}/missions`, { title: 'Draft the supporting dialogue', goal: 'Write two short radio lines.' });
  const plan = { agentId: specialistConsultant.id, action: 'plan', instructions: 'Write two distinct radio warnings.' };
  assert.equal((await send(`${manual}/tasks`, { ...plan, specialist: 'Unknown agent' })).status, 409);
  assert.equal((await send(`${manual}/tasks`, { ...plan, action: 'test', specialist: 'Dialogue Specialist' })).status, 400);
  await post(`${manual}/tasks`, { ...plan, specialist: 'Dialogue Specialist' });
  const manualTask = missions.details(project, manual.split('/').at(-1)).tasks[0];
  assert.equal(JSON.parse(manualTask.input).specialistWork.roleId, 'dialogue-specialist');
  assert.deepEqual(JSON.parse(manualTask.input).projectDecisions, currentDecisions);

  await writeFile(join(workspace, 'source.txt'), 'Reviewed relay package');
  await writeFile(join(workspace, 'relay.mjs'), "import { copyFile } from 'node:fs/promises';\n" +
    "import { join } from 'node:path';\n" +
    "if (process.argv[2]) await copyFile('source.txt', join(process.argv[2], 'relay.dat'));\n" +
    "else console.log('Relay verified');\n");
  const profile = { probe: { tool: 'node', args: ['--version'], line: process.version },
    test: [{ tool: 'node', args: ['relay.mjs'], line: 'Relay verified' }],
    build: [{ tool: 'node', args: ['relay.mjs', '{output}'] }] };
  await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Relay', version: process.version.slice(1),
    inputs: ['source.txt', 'relay.mjs'], profiles: { windows: profile, linux: profile, macos: profile } }));
  const buildReviewPath = await post(reviewRoute, { briefId });
  const buildReviewId = buildReviewPath.split('/').at(-1);
  await post(buildReviewPath + '/authorize', { mode: 'mission', reviewed: missions.details(project, buildReviewId).reviewKey });
  for (let index = 0; index < 6; index++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  const buildReview = missions.details(project, buildReviewId);
  assert.equal(buildReview.complete, true);
  const buildIntake = modelRequests.at(-1).messages[1].content;
  const portableAssignments = JSON.parse(buildIntake).assignments.filter(assignment => assignment.agentId === portableSpecialist.id);
  assert.deepEqual(portableAssignments.map(assignment => assignment.actions), [['build', 'test']]);
  assert.doesNotMatch(buildIntake, /relay\.mjs|source\.txt/u);
  const buildProposalPath = buildReviewPath + '/tasks/' + buildReview.tasks.at(-1).id + '/proposal';
  let buildPath;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await page.goto(origin + base);
      await page.getByRole('link', { name: 'Project decisions', exact: true }).click();
      await page.getByRole('heading', { name: 'Project decisions', exact: true }).waitFor();
      const record = page.locator('section.panel').filter({ has: page.getByRole('heading', { name: 'Record a decision', exact: true }) });
      await record.getByLabel('Decision title').fill('Audio pacing');
      await record.getByLabel('Outcome').selectOption('accepted');
      await record.getByLabel('Direction or option').fill('Leave silence between relay pulses.');
      await record.getByLabel('Reason for deciding').fill('Give the player time to parse the signal.');
      await record.getByRole('button', { name: 'Record decision' }).click();
      await page.getByRole('paragraph').filter({ hasText: 'Leave silence between relay pulses.' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.goto(origin + base);
      const form = page.locator('form[action="' + buildProposalPath + '"]');
      const proposal = page.locator('details').filter({ has: form });
      await proposal.getByText('Compare mission options', { exact: true }).click();
      await proposal.getByRole('button', { name: 'Draft this mission' }).first().click();
      await page.waitForURL(url => url.pathname.startsWith(base + '/missions/'));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      buildPath = new URL(page.url()).pathname;
    } finally {
      await browser.close();
    }
  } else {
    buildPath = await post(buildProposalPath, { option: '0' });
  }
  const buildId = buildPath.split('/').at(-1);
  const buildDraft = missions.details(project, buildId);
  assert.equal(buildDraft.state, 'draft');
  assert.deepEqual(buildDraft.tasks.map(task => task.action), ['test', 'build']);
  assert.deepEqual(JSON.parse(buildDraft.tasks[1].input).portable.commands.build, profile.build);
  assert.doesNotMatch(JSON.stringify(buildDraft), /unreviewed-model-command/u);
  assert.match(await (await send(buildPath)).text(), /Review pipeline commands and inputs/u);
  assert.equal(await post(buildProposalPath, { option: '0' }), buildPath);
  assert.equal(await worker.tick(), false);
  assert.deepEqual(store.portableEngines.list(project), []);
  await post(buildPath + '/authorize', { mode: 'mission', reviewed: buildDraft.reviewKey });
  for (let index = 0; index < 4; index++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  const completedBuild = missions.details(project, buildId);
  assert.equal(completedBuild.complete, true, JSON.stringify(completedBuild.tasks.map(task => task.answer)));
  assert.match(completedBuild.tasks[0].answer, /Relay verified/u);
  const [packageResult] = store.portableEngines.list(project).filter(result => result.action === 'build');
  assert.equal(await readFile(join(packageResult.output_directory, 'relay.dat'), 'utf8'), 'Reviewed relay package');

  const stalePath = await post(buildProposalPath, { option: '1' });
  const staleId = stalePath.split('/').at(-1);
  const staleDraft = missions.details(project, staleId);
  await writeFile(join(workspace, 'source.txt'), 'Updated after review');
  await post(stalePath + '/authorize', { mode: 'mission', reviewed: staleDraft.reviewKey });
  assert.equal(await worker.tick(), true);
  await runner.stop();
  at += 4000;
  assert.equal(await worker.tick(), true);
  const staleTask = missions.details(project, staleId).tasks[0];
  assert.equal(staleTask.run_state, 'failed');
  assert.match(staleTask.answer, /changed after review/u);
  assert.equal(store.portableEngines.list(project).filter(result => result.action === 'build').length, 1);

  missions.saveScope(project, { ...testScope, actions: ['plan'] });
  assert.equal((await send(proposalPath, { option: '0' })).status, 409);
  missions.saveScope(project, testScope);
  const chosenPath = await post(proposalPath, { option: '0' });
  assert.equal(await post(proposalPath, { option: '0' }), chosenPath);
  const chosenId = chosenPath.split('/').at(-1);
  const chosen = missions.details(project, chosenId);
  assert.equal(chosen.state, 'draft');
  assert.equal(chosen.brief.id, briefId);
  assert.deepEqual(chosen.tasks.map(task => [task.agent_id, task.action]), [[qa, 'test']]);
  assert.equal(chosen.proposal.mission_id, reviewId);
  assert.equal(await worker.tick(), false);
  assert.equal(dispatched.length, 0);

  const noAutomatic = { briefId, group: 'production-roundtable', requestId: randomUUID(), expectedScopeId: missions.scope(project).id };
  assert.equal((await send(reviewRoute, noAutomatic)).status, 409);
  const yoloScope = { ...roundtableScope, mode: 'yolo' };
  const scopeId = missions.saveScope(project, yoloScope);
  const automatic = (await post(reviewRoute, { briefId })).split('/').at(-1);
  const nextReview = missions.details(project, automatic);
  assert.equal(nextReview.state, 'ready');
  assert.equal(nextReview.approved_by, null);
  const automaticRoundtable = (await post(reviewRoute, { briefId, group: 'roundtable' })).split('/').at(-1);
  assert.equal(missions.details(project, automaticRoundtable).state, 'ready');
  await post(`${base}/missions/${automatic}/pause`, {});
  await post(`${base}/missions/${automaticRoundtable}/pause`, {});
  const alternate = (await post(proposalPath, { option: '1' })).split('/').at(-1);
  assert.equal(missions.details(project, alternate).state, 'draft');

  const production = { ...noAutomatic, expectedScopeId: scopeId };
  assert.equal((await send(reviewRoute, noAutomatic)).status, 409);
  assert.equal((await send(reviewRoute, { ...production, requestId: 'invalid' })).status, 409);
  let productionPath;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await page.goto(origin + base);
      const productionForm = page.locator(`#brief-${briefId} details`).filter({ hasText: 'Production roundtable' });
      await productionForm.getByText('Production roundtable', { exact: true }).click();
      production.requestId = await productionForm.locator('[name="requestId"]').inputValue();
      await productionForm.getByRole('button', { name: 'Convene and run the recommendation' }).click();
      await page.waitForURL(url => url.pathname.startsWith(base + '/missions/'));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      productionPath = new URL(page.url()).pathname;
    } finally {
      await browser.close();
    }
  } else {
    productionPath = await post(reviewRoute, production);
  }
  const productionDecisions = store.projectDecisions.context(project);
  await post(decisionsPath, { id: randomUUID(), title: 'End cards', outcome: 'accepted',
    direction: 'Close with the restored relay hum.', rationale: 'Keep the ending in the station.' });
  assert.equal(await post(reviewRoute, production), productionPath);
  const productionId = productionPath.split('/').at(-1);
  const advance = async (steps, activeWorker = worker) => {
    for (let index = 0; index < steps; index++) {
      assert.equal(await activeWorker.tick(), true);
      await runner.stop();
      at += 4000;
    }
  };
  await advance(roundtableTeam.length * 2 - 1);
  const lead = missions.details(project, productionId).tasks.at(-1);
  assert.deepEqual(JSON.parse(lead.proposal_missions), {});
  const productionReview = JSON.parse(modelRequests.at(-1).messages[1].content);
  assert.deepEqual(productionReview.assignments.map(({ agentId, actions }) => [agentId, actions]), [[portableSpecialist.id, ['build', 'test']]]);
  assert.doesNotMatch(JSON.stringify(productionReview), /relay\.mjs|source\.txt/u);
  assert.deepEqual(productionReview.projectDecisions, productionDecisions);
  await advance(1, createMissionWorker({ missions, runner, clock: () => at }));
  const productionLead = missions.details(project, productionId).tasks.at(-1);
  const [followUp] = Object.values(JSON.parse(productionLead.proposal_missions));
  const followUpPath = `${base}/missions/${followUp}`;
  assert.equal(await post(`${productionPath}/tasks/${productionLead.id}/proposal`, { option: '0' }), followUpPath);
  assert.match(await (await send(base)).text(), new RegExp(`href="${followUpPath}">Open mission`, 'u'));
  const followUpWork = missions.details(project, followUp);
  assert.equal(followUpWork.gameDesignVersion, 2);
  assert.deepEqual(followUpWork.projectDecisions, productionDecisions);
  assert.equal(followUpWork.state, 'ready');
  assert.equal(followUpWork.proposal.mission_id, productionId);
  assert.equal(followUpWork.approved_by, null);
  assert.deepEqual(followUpWork.tasks.map(task => task.action), ['test', 'build']);
  const [autoTest, autoBuild] = followUpWork.tasks.map(task => JSON.parse(task.input).portable);
  assert.deepEqual(autoTest, autoBuild);
  assert.deepEqual(autoBuild.commands.build, profile.build);
  assert.match(await (await send(productionPath)).text(), /Pause roundtable work/u);
  const claimedBeforePause = missions.claim(at, 'send');
  assert.equal(claimedBeforePause.mission_id, followUp);
  await post(`${productionPath}/pause`, {});
  assert.equal(missions.confirmSend(claimedBeforePause, at), false);
  assert.equal(missions.record(claimedBeforePause, { state: 'sending', nextAt: at }, at), true);
  const reopened = openStudio(database);
  try {
    assert.deepEqual(reopened.missions.details(project, followUp).projectDecisions, productionDecisions);
    assert.equal(reopened.projectDecisions.context(project)[0].title, 'End cards');
    assert.equal(reopened.missions.details(project, followUp).roundtable.state, 'paused');
    assert.equal(reopened.missions.claim(at, 'send'), null);
  } finally { reopened.close(); }
  const unrelatedReview = `${base}/missions/${automatic}`;
  await post(`${unrelatedReview}/resume`, {});
  const independentClaim = missions.claim(at, 'send');
  assert.equal(independentClaim?.mission_id, automatic);
  await post(`${unrelatedReview}/pause`, {});
  assert.equal(missions.record(independentClaim, { state: 'sending', nextAt: at }, at), true);
  assert.equal(await worker.tick(), false);
  assert.match(await (await send(followUpPath)).text(), /Status · Held by roundtable[\s\S]*Dispatch held/u);
  await post(`${productionPath}/resume`, {});
  await advance(1);
  await post(`${productionPath}/pause`, {});
  await advance(1);
  assert.equal(missions.details(project, followUp).tasks[0].run_state, 'completed');
  assert.equal(await worker.tick(), false);
  await post(`${followUpPath}/pause`, {});
  await post(`${productionPath}/resume`, {});
  assert.equal(await worker.tick(), false);
  await post(`${followUpPath}/resume`, {});
  await advance(2);
  assert.equal(missions.details(project, followUp).complete, true);
  const packageId = missions.details(project, followUp).tasks[1].delivery_id;
  const newPackage = store.portableEngines.list(project).find(result => result.id === packageId);
  assert.equal(await readFile(join(newPackage.output_directory, 'relay.dat'), 'utf8'), 'Updated after review');
  assert.deepEqual(store.catalog(), []);
  assert.equal(dispatched.length, 0);

  const alternateProduction = await post(`${productionPath}/tasks/${productionLead.id}/proposal`, { option: '1' });
  await post(`${productionPath}/pause`, {});
  missions.saveScope(project, { ...yoloScope, actions: [...yoloScope.actions, 'capture'] });
  const laterOption = missions.details(project, alternateProduction.split('/').at(-1));
  await post(`${alternateProduction}/authorize`, { mode: 'yolo', reviewed: laterOption.reviewKey });
  assert.equal(await worker.tick(), false);
  assert.match(await (await send(productionPath)).text(), /Resume roundtable work/u);
  await post(`${productionPath}/resume`, {});
  await advance(2);
  assert.equal(missions.details(project, laterOption.id).complete, true);

  for (const stop of ['pause', 'scope change']) {
    const activeScopeId = missions.saveScope(project, yoloScope);
    const heldPath = await post(reviewRoute, { ...production, requestId: randomUUID(), expectedScopeId: activeScopeId });
    await advance(roundtableTeam.length * 2 - 1);
    if (stop === 'pause') await post(`${heldPath}/pause`, {});
    else missions.saveScope(project, roundtableScope);
    await advance(1);
    const heldLead = missions.details(project, heldPath.split('/').at(-1)).tasks.at(-1);
    assert.equal(heldLead.run_state, 'completed');
    assert.match(heldLead.last_error, /Automatic handoff held/u);
    assert.deepEqual(JSON.parse(heldLead.proposal_missions), {});
  }

  const staleScopeId = missions.saveScope(project, yoloScope);
  const staleProduction = { ...production, requestId: randomUUID(), expectedScopeId: staleScopeId };
  const staleProductionPath = await post(reviewRoute, staleProduction);
  await writeFile(join(workspace, 'source.txt'), 'Changed after opting into the roundtable');
  assert.equal(await post(reviewRoute, staleProduction), staleProductionPath);
  await advance(roundtableTeam.length * 2);
  const staleProductionLead = missions.details(project, staleProductionPath.split('/').at(-1)).tasks.at(-1);
  const staleFollowUp = JSON.parse(staleProductionLead.proposal_missions)['0'];
  await advance(2);
  assert.equal(missions.details(project, staleFollowUp).tasks[0].run_state, 'failed');
  assert.match(missions.details(project, staleFollowUp).tasks[0].answer, /changed after review/u);
  assert.equal(missions.details(project, staleFollowUp).tasks[1].run_state, null);
  assert.equal(await worker.tick(), false);

  missions.saveScope(project, roundtableScope);
  await post(`${chosenPath}/authorize`, { mode: 'mission', reviewed: missions.details(project, chosenId).reviewKey });
  assert.equal(await worker.tick(), true);
  assert.equal(dispatched.length, 1);
});

test('model output cannot add tasks outside its numbered assignment and action pairs', () => {
  const assignments = [{ number: 1, name: 'QA Lead', agentId: 'qa', actions: ['test'] }];
  const option = (title, task) => ({ title, goal: 'Verify the relay.', tradeoff: 'Limited scope.',
    tasks: [{ instructions: 'Run a smoke test.', ...task }] });
  for (const task of [{ assignment: 2, action: 'test' }, { assignment: 1, action: 'build' }]) {
    const answer = { recommendation: 1, rationale: 'Fast feedback.',
      options: [option('A', { assignment: 1, action: 'test' }), option('B', task)] };
    assert.throws(() => leadProposal(assignments, JSON.stringify(answer)), /eligible assignments/u);
  }
  const valid = { assignment: 1, action: 'test', instructions: 'Run the saved check.' };
  const duplicate = { recommendation: 1, rationale: 'The check covers the required behavior.',
    options: [option('Single check', valid), { ...option('Duplicate check', valid), tasks: [valid, { ...valid, instructions: 'Repeat it.' }] }] };
  assert.throws(() => leadProposal(assignments, JSON.stringify(duplicate), 'Main Studio Agent', 2, true), /eligible assignments/u);
  assert.throws(() => departmentAdvice('game-systems-lead', JSON.stringify({ report: 'Write dialogue.', nominee: 'npc-writer' })),
    /eligible nomination/u);
});
