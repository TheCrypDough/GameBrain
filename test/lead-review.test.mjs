import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ffmpegSpecialist } from '../src/film-runner.mjs';
import { departmentAdvice, leadProposal, leadReviewTeam, roundtableTeam, studioLead } from '../src/lead-review.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaRunner } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant, specialistTeams } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('studio leads turn a Canvas brief into scoped proposals and a separate draft', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-lead-review-')));
  const store = openStudio(':memory:');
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
      content = JSON.stringify({ recommendation: 1, rationale: 'Test the relay early before dressing the room.', options: [
        { title: 'Test the station relay', goal: 'The input correctly restores the relay.', tradeoff: 'Fast feedback before art.',
          tasks: [task(qa, 'test', 'Verify the correct input and wrong input outcomes.')] },
        { title: 'Plan the starlight mystery', goal: 'Document two ways to reveal the room.', tradeoff: 'More time for atmosphere.',
          tasks: intake.roundtable ? [
            task(producer, 'plan', 'Outline the opening sequence.'),
            task(specialistConsultant.id, 'plan', 'Write the opening beat and its acceptance check.')
          ] : [task(producer, 'plan', 'Write the opening beat and its acceptance check.')] }
      ] });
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
    address: `http://127.0.0.1:${modelServer.address().port}` });
  const runner = createProductionRunner({ openBot: {
    async listAgents() { return [{ id: qa, name: 'QA Lead', actions: ['test'] }, { id: 'unscoped', name: 'Unscoped' }]; },
    async queue(request) { dispatched.push(request); return { deliveryId: 'fixture-qa-job', status: 'queued' }; }
  }, localText: ollama, ffmpeg: { async ready() { return true; }, async stop() {} } });
  const studio = createStudioServer({ store, runner, accessKey }).listen(0, '127.0.0.1');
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
  const reviewRoute = `${base}/missions/lead-review`;
  const testScope = { workspace, mode: 'mission', agentIds: [...team, qa, ffmpegSpecialist.id], actions: ['plan', 'test', 'render'] };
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
  assert.deepEqual(intake.reports, [
    { specialist: 'Producer', report: 'Use a one-room relay test.' },
    { specialist: 'Creative Director', report: 'Preserve the starlight mystery.' }
  ]);
  assert.ok(!intake.assignments.some(item => [studioLead.id, ffmpegSpecialist.id, 'unscoped'].includes(item.agentId)));
  assert.ok(!JSON.stringify(modelRequests).includes(workspace));
  assert.equal(modelRequests[2].tools, undefined);
  assert.match(await (await send(base)).text(), /Compare mission options[\s\S]*Test the station relay/u);

  missions.saveScope(project, roundtableScope);
  const roundtablePath = await post(reviewRoute, { briefId, group: 'roundtable' });
  const roundtableId = roundtablePath.split('/').at(-1);
  const roundtable = missions.details(project, roundtableId);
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
  assert.ok(packets.every(packet => packet.brief === brief && packet.ownerContext.length === 1 && packet.ownerContext[0] === past));
  assert.ok(packets.slice(0, -2).every(packet => packet.reports.length === 0));
  assert.deepEqual(packets.at(-2).reports.map(report => report.specialist), participants.slice(0, -2));
  assert.deepEqual(packets.at(-1).reports.map(report => report.specialist), participants.slice(0, -1));
  const nominees = packets.at(-1).assignments.filter(assignment => assignment.agentId === specialistConsultant.id);
  assert.deepEqual(nominees.map(assignment => [assignment.roleId, assignment.actions]), [['gdd-specialist', ['plan']]]);
  const fullCanvas = await (await send(base)).text();
  assert.match(fullCanvas, /Convene project roundtable/u);
  assert.match(fullCanvas, /Review from Engineering Lead\./u);
  assert.match(fullCanvas, /Compare mission options/u);
  const roundtableProposal = `${roundtablePath}/tasks/${roundtable.tasks.at(-1).id}/proposal`;
  missions.saveScope(project, testScope);
  assert.equal((await send(roundtableProposal, { option: '1' })).status, 409);
  missions.saveScope(project, roundtableScope);
  const roundtableDraftPath = await post(roundtableProposal, { option: '1' });
  const roundtableDraftId = roundtableDraftPath.split('/').at(-1);
  const roundtableDraft = missions.details(project, roundtableDraftId);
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
  await post(`${chosenPath}/authorize`, { mode: 'mission', reviewed: chosen.reviewKey });
  assert.equal(await worker.tick(), true);
  assert.equal(dispatched.length, 1);

  missions.saveScope(project, { ...roundtableScope, mode: 'yolo' });
  const automatic = (await post(reviewRoute, { briefId })).split('/').at(-1);
  const nextReview = missions.details(project, automatic);
  assert.equal(nextReview.state, 'ready');
  assert.equal(nextReview.approved_by, null);
  const automaticRoundtable = (await post(reviewRoute, { briefId, group: 'roundtable' })).split('/').at(-1);
  assert.equal(missions.details(project, automaticRoundtable).state, 'ready');
  const alternate = (await post(proposalPath, { option: '1' })).split('/').at(-1);
  assert.equal(missions.details(project, alternate).state, 'draft');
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
  assert.throws(() => departmentAdvice('game-systems-lead', JSON.stringify({ report: 'Write dialogue.', nominee: 'npc-writer' })),
    /eligible nomination/u);
});
