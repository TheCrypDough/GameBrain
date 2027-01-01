import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { replyOffers, selectedReplies } from '../src/selected-replies.mjs';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adviceHandoff, advicePassages, adviceQuestion, selectAdvice } from '../src/advice-check.mjs';
import { studioLead } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('advice checks cite saved passages, distinguish uncertainty and reject unsupported reports', () => {
  const source = { body: 'Use a steady light.\nCount the flashes.', excerpt: true };
  assert.deepEqual(advicePassages(source.body), ['Use a steady light.', 'Count the flashes.']);
  const selection = selectAdvice(source.body, { designChoice: '1', testChoice: '2' });
  const data = { designEffect: 'Continuous light.', testRequirement: 'Brightness changes.',
    verdict: 'conflict', reason: 'Counting requires changes in brightness.',
    passCondition: 'Players locate the steady light with sound muted.' };
  const parse = changes => adviceHandoff(selection, source.excerpt, JSON.stringify({ ...data, ...changes })).answer;
  assert.match(parse({}), /conflict.*“Use a steady light\.”.*“Count the flashes\.”.*excerpt only.*No playtest/su);
  assert.match(parse({ verdict: 'unclear' }), /More information needed/u);
  for (const testChoice of ['-1', '0', '3', '1.2', 'invented', undefined]) {
    assert.throws(() => selectAdvice(source.body, { designChoice: '1', testChoice }), /Select a recommendation/u);
  }
  for (const invalid of [{ verdict: 'passed' }, { test: 'invented' },
    { reason: ' ' }, { passCondition: 'x'.repeat(501) }, { extra: true }]) {
    assert.throws(() => parse(invalid), /complete advice check/u);
  }
  assert.throws(() => adviceHandoff(selection, false, '{}'), /complete advice check/u);
});

test('Canvas routes a shared question and its follow-up to chosen specialists under the project scope', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-canvas-question-')));
  const database = join(workspace, 'studio.sqlite');
  const store = openStudio(database);
  const { missions } = store;
  const seen = [];
  let engineeringReady = false;
  const backend = {
    provider: 'ollama', model: 'canvas-fiction:fixture',
    async installedDigest() { return 'b'.repeat(64); },
    async complete({ messages, format }) {
      const packet = JSON.parse(messages[1].content);
      const system = messages[0].content;
      seen.push({ packet, system });
      if (packet.assignments) {
        assert.ok(format);
        const team = ['npc-writer',engineeringReady?'engineering-lead':'qa-playtest-lead'];
        const options = team.map((roleId, index) => ({
          title: index ? 'Check the beacon' : 'Write a line', goal: 'Clarify the signal.',
          tradeoff: index ? 'Check first.' : 'Faster iteration.',
          tasks: [{ assignment: packet.assignments.find(a => a.roleId === roleId).number, action: 'plan',
            instructions: 'Explain the signal to the archivist.' }]
        }));
        return { complete: true, message: { role: 'assistant', content: JSON.stringify({ recommendation: 1, rationale: 'Make one line testable.', options }) } };
      }
      assert.equal(format, null);
      if (packet.question) return { complete: true, message: { role: 'assistant', content: 'Private note for this consultation.' } };
      if (packet.canvasReply) return { complete: true, message: { role: 'assistant', content: 'The light is our way home.' } };
      assert.match(system, /source post and preceding question as reference material/u);
      if (system.includes('Engineering Lead')) return engineeringReady
        ? {complete:true,message:{role:'assistant',content:'Keep the beacon bright for two seconds.'}}
        : { complete: false };
      const answer = system.includes('QA & Playtest Lead')
        ? 'Walk the route with sound muted and check the beacon cue.'
        : packet.sourcePost.precedingQuestion ? 'Give the archivist one line after the muted cue.' : 'Let the archivist notice the signal first.';
      return { complete: true, message: { role: 'assistant', content: answer } };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  const key = 'studio-canvas-question-fixture';
  const server = createStudioServer({ store, runner, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(workspace, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, signedIn = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, Cookie: signedIn ? cookie : '' },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function post(path, fields) {
    const result = await send(path, fields);
    assert.equal(result.status, 303, await result.text());
    return result.headers;
  }
  async function drain() {
    for (let turn = 0; turn < 12; turn++) {
      if (!await worker.tick()) return;
      await runner.stop();
    }
    assert.fail('The test queue did not settle.');
  }
  async function authorize(base, missionId, mode = 'mission') {
    await post(`${base}/missions/${missionId}/authorize`, { mode, reviewed: missions.details(base.split('/').at(-1), missionId).reviewKey });
  }
  cookie = (await post('/studio/sign-in', { key })).get('set-cookie').split(';')[0];
  const projectFields = { title: 'Tidal Archive', media: 'game', creator: 'Studio', description: 'A quiet signal puzzle.' };
  const project = store.createProject(projectFields);
  const other = store.createProject({ ...projectFields, title: 'Another studio project' });
  const base = '/studio/projects/' + project;
  const scope = { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const briefId = randomUUID();
  const brief = 'The archivist follows a light signal through the flooded stacks.';
  const cut = store.addRevision(project, { label: 'Silent signal', url: 'https://example.test/signal', destination: 'external', notes: 'Original cue.' });
  const nextCut = store.addRevision(project, { label: 'New signal', url: 'https://example.test/second', destination: 'external', notes: 'New cue.' });
  const keep = revisionId => store.canvasVersions.change(project, { expected: store.canvasVersions.state(project).key, action: 'keep', revisionId });
  keep(cut);
  const question = 'How should the first signal cue teach the route?';
  await post(base + '/conversation', { id: briefId, brief });
  const source = base + '/conversation/question/brief/' + briefId;
  const anonymous = await send(source, undefined, false);
  assert.equal(anonymous.status, 303);
  assert.equal(anonymous.headers.get('location'), '/studio/sign-in');
  assert.equal((await send(source, {}, false)).status, 401);
  assert.equal((await send(source.replace(project, other))).status, 404);
  assert.match(await (await send(source)).text(), /Allow Plan for Local specialist conversations/u);
  missions.saveScope(project, scope);
  missions.saveScope(other, scope);
  const originalDecision = { id: randomUUID(), title: 'Signal accessibility', outcome: 'accepted',
    direction: 'The first signal has a visual cue.', rationale: 'Players can learn the route without hearing the radio.' };
  await post(base + '/decisions', originalDecision);
  await post(base.replace(project, other) + '/decisions', { ...originalDecision, id: randomUUID(), direction: 'Foreign project decision.' });

  const privateId = randomUUID();
  await post(base + '/team/npc-writer', { id: privateId, message: 'Private starting conversation.' });
  const [privateMessage] = missions.consultations.thread(project, 'npc-writer', 1).messages;
  await authorize(base, privateMessage.mission_id);
  await drain();
  const [privateTask] = missions.details(project, privateMessage.mission_id).tasks;
  assert.equal(privateTask.run_state, 'completed');
  const privateSource = base + '/conversation/question/handoff/' + privateTask.id;
  assert.equal((await send(privateSource)).status, 404);
  assert.doesNotMatch(await (await send(base)).text(), /Private note for this consultation/u);

  const form = { question, scopeId: missions.scope(project).id, requestId: randomUUID(),
    'role-npc-writer': 'yes', 'role-qa-playtest-lead': 'yes' };
  const unsupported = { ...form, 'role-unknown-role': 'yes' };
  assert.equal((await send(source, unsupported)).status, 400);
  let missionPath;
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + base);
      await page.getByRole('link', { name: 'Ask specialists about this brief' }).click();
      await page.getByText(brief, { exact: true }).waitFor();
      form.requestId = await page.locator('input[name=requestId]').inputValue();
      await page.getByLabel('Your question').fill(question);
      await page.getByText('Narrative & Worlds', { exact: true }).click();
      await page.getByLabel('NPC Writer', { exact: true }).check();
      await page.getByText('QA & Playtest', { exact: true }).click();
      await page.getByLabel('QA & Playtest Lead', { exact: true }).check();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByRole('button', { name: 'Draft Canvas question' }).click();
      await page.getByRole('heading', { name: 'Canvas specialist question', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      missionPath = new URL(page.url()).pathname;
    } finally { await browser.close(); }
  } else missionPath = (await post(source, form)).get('location');
  assert.equal((await post(source, form)).get('location'), missionPath);
  assert.equal((await send(source, { ...form, question: 'Different question.' })).status, 409);
  const missionId = missionPath.split('/').at(-1);
  const draft = missions.details(project, missionId);
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.canvasQuestion.recipients, ['NPC Writer', 'QA & Playtest Lead']);
  assert.equal(draft.canvasQuestion.source.postId, briefId);
  assert.equal(draft.canvasQuestion.source.body, brief);
  assert.equal(draft.canvasReference.revisionId, cut);
  assert.match(await (await send(missionPath)).text(), /Canvas version at planning time/u);
  keep(nextCut);
  assert.equal(await worker.tick(), false);
  assert.equal(seen.length, 1);
  assert.equal((await send(`${missionPath}/tasks/${draft.tasks[0].id}/remove`, {})).status, 409);
  await authorize(base, missionId);
  await drain();
  const [writer, qa] = missions.details(project, missionId).tasks;
  assert.equal(writer.run_state, 'completed', writer.last_error);
  assert.equal(qa.run_state, 'completed', qa.last_error);
  for (const { packet } of seen.slice(1)) {
    assert.equal(packet.missionGoal, question);
    assert.equal(packet.sourcePost.text, brief);
    assert.equal(packet.canvasReference.revisionId, cut);
    assert.equal(packet.canvasReference.source, 'Working version');
    assert.equal(packet.canvasReference.evidence, 'No review or browser checks supplied for this version.');
    assert.equal(packet.priorHandoff, undefined);
    assert.deepEqual(packet.projectDecisions, [originalDecision]);
    assert.doesNotMatch(JSON.stringify(packet), /Private note|Private starting conversation/u);
  }
  const canvas = await (await send(base)).text();
  assert.match(canvas, /Silent signal · No browser checks supplied/u);
  assert.match(seen.at(-1).system, /No browser test results were supplied/u);
  assert.match(canvas, /Asked NPC Writer, QA &amp; Playtest Lead/u);
  assert.match(canvas, /Walk the route with sound muted/u);
  assert.match(canvas, /Let the archivist notice the signal first/u);
  assert.doesNotMatch(canvas, /Private note for this consultation/u);

  const replySource = base + '/conversation/question/handoff/' + qa.id;
  assert.match(await (await send(missionPath)).text(), /Ask about this reply/u);
  assert.equal((await send(replySource.replace(project, other))).status, 404);
  assert.match(await (await send(replySource)).text(), /How should the first signal cue teach the route/u);
  const followUp = 'What should the archivist say after the silent cue?';
  missions.saveScope(project, { ...scope, mode: 'yolo' });
  assert.equal((await send(replySource, { ...form, question: followUp, requestId: randomUUID() })).status, 409);
  const secondPath = (await post(replySource, { question: followUp, scopeId: missions.scope(project).id, requestId: randomUUID(),
    'role-engineering-lead': 'yes', 'role-npc-writer': 'yes' })).get('location');
  const second = secondPath.split('/').at(-1);
  assert.equal(missions.details(project, second).state, 'ready');
  await drain();
  assert.deepEqual(missions.details(project, second).tasks.map(task => task.run_state), ['failed', 'completed']);
  assert.equal(seen.at(-1).packet.sourcePost.text, qa.answer);
  assert.equal(seen.at(-1).packet.sourcePost.precedingQuestion, question);
  assert.equal(seen.at(-1).packet.canvasReference.revisionId, cut);
  assert.equal(seen.at(-1).packet.missionGoal, followUp);
  assert.equal(seen.at(-1).packet.canvasBrief, brief);

  const reopened = openStudio(database);
  try {
    const chat = reopened.conversation(project).recent;
    assert.deepEqual(chat.filter(item => item.kind === 'question').map(item => item.body), [question, followUp]);
    assert.equal(chat.find(item => item.id === qa.id).canvas_question_mission, missionId);
    assert.ok(chat.some(item => item.body === 'Give the archivist one line after the muted cue.'));
    assert.ok(!chat.some(item => item.body === 'Private note for this consultation.'));
  } finally { reopened.close(); }

  // Revisit the original replies after a different working version, follow-up and private consultation.
  const route = base + '/conversation/plan/' + qa.id;
  const planning = { ...scope, agentIds: [...scope.agentIds, studioLead.id] };
  const group = { teamPlan: 'yes', requestId: randomUUID(), scopeId: missions.scope(project).id, focus: 'Compare a line with a silent cue.' };
  assert.equal((await send(route, group)).status, 409);
  assert.equal((await send(source, { ...form, ...group })).status, 409);
  group.scopeId = missions.saveScope(project, planning);
  assert.equal((await send(route.replace(qa.id, privateTask.id), group)).status, 404);
  assert.equal((await send(route.replace(project, other), group)).status, 404);
  const [failed, completed] = missions.details(project, second).tasks;
  assert.equal((await send(route.replace(qa.id, failed.id), group)).status, 404);
  assert.equal((await send(route.replace(qa.id, completed.id), group)).status, 409);
  const groupPage = await (await send(route)).text();
  assert.match(groupPage, /Compare all 2 replies/u);
  assert.doesNotMatch(groupPage, /Private note|after the muted cue/u);
  const planPath = (await post(route, group)).get('location');
  assert.equal((await post(route, group)).get('location'), planPath);
  assert.equal((await send(route, { ...group, teamPlan: 'no' })).status, 409);
  const plan = planPath.split('/').at(-1);
  assert.equal(missions.details(project, plan).state, 'draft');
  assert.equal(await worker.tick(), false);
  await authorize(base, plan);
  await drain();
  const planningPacket = seen.at(-1).packet;
  assert.equal(planningPacket.canvasReference.revisionId, cut);
  assert.equal(planningPacket.canvasReply.question, question);
  assert.equal(planningPacket.canvasReply.focus, group.focus);
  assert.deepEqual(planningPacket.canvasReply.replies.map(item => item.text), [writer.answer, qa.answer]);
  assert.doesNotMatch(JSON.stringify(planningPacket), /Private note|Foreign project|after the muted cue/u);
  const [lead] = missions.details(project, plan).tasks;
  assert.equal(lead.run_state, 'completed', lead.last_error ?? lead.answer);
  const choice = (await post(planPath + '/tasks/' + lead.id + '/proposal', { option: '0' })).get('location');
  const work = choice.split('/').at(-1);
  assert.equal(missions.details(project, work).state, 'draft');
  const alternate = (await post(planPath + '/tasks/' + lead.id + '/proposal', { option: '1' })).get('location').split('/').at(-1);
  assert.notEqual(alternate, work);
  assert.deepEqual(missions.details(project, alternate).canvasReplyPlan, missions.details(project, work).canvasReplyPlan);
  assert.equal((await send(base + '/missions/' + alternate + '/authorize',
    { mode: 'mission', reviewed: missions.details(project, work).reviewKey })).status, 409);
  await authorize(base, work);
  await drain();
  assert.equal(missions.details(project, alternate).state, 'draft');
  assert.deepEqual(seen.at(-1).packet.canvasReply, planningPacket.canvasReply);
  assert.equal(seen.at(-1).packet.canvasReference.revisionId, cut);
  assert.equal(missions.details(project, work).canvasReference.revisionId, cut);
  assert.equal(missions.details(project, work).tasks[0].answer, 'The light is our way home.');

  // A missing answer does not erase another recipient’s reply or produce invented consensus.
  const missing = (await post(source, { ...group, requestId: randomUUID(), question, 'role-engineering-lead': 'yes',
    'role-npc-writer': 'yes' })).get('location').split('/').at(-1);
  assert.equal(missions.details(project, missing).state, 'draft');
  assert.equal(await worker.tick(), false);
  await authorize(base, missing);
  const before = seen.length;
  await drain();
  const partial = missions.details(project, missing).tasks;
  assert.deepEqual(partial.map(task => task.run_state), ['failed', 'completed', 'failed']);
  assert.match(partial.at(-1).last_error, /needs every specialist reply/u);
  assert.equal(seen.length - before, 2);
  assert.ok(seen.slice(before).every(turn => !JSON.stringify(turn.packet).includes(group.focus)));

  const rootPath = base + '/missions/' + missing;
  const retry = rootPath + '/catch-up';
  const open = missions.catchUp.view(project, missing);
  assert.ok(open?.key, JSON.stringify(open));
  assert.deepEqual(open.choices.map(c => c.name), ['Engineering Lead', studioLead.name]);
  assert.equal(open.answered, 1);
  assert.match(await (await send(rootPath)).text(), /Draft for 1 missing specialist/u);
  assert.match(await (await send(base + '/canvas')).text(), /Check missing replies/u);
  assert.equal((await send(retry, { key: open.key }, false)).status, 401);
  assert.equal((await send(retry.replace(project, other), { key: open.key })).status, 404);
  assert.equal((await send(retry, { key: open.key, message: 'inject' })).status, 400);
  assert.equal((await send(retry, { key: 'stale' })).status, 409);
  assert.equal((await send(missionPath + '/catch-up', { key: open.key })).status, 409);
  const change = (person, model) => missions.consultations.changeModel(project,person,model,missions.consultations.routing(project).stamp);
  const namedLocal = {id:'saved-local',provider:'ollama',model:'my-model',digest:'c'.repeat(64)};
  const sub = {id:'sub-'+'e'.repeat(24),provider:'claude',model:'example',digest:'e'.repeat(64)};
  change('engineering-lead',sub);
  assert.match(missions.catchUp.view(project,missing).reason,/version or other evidence/u);
  assert.equal((await send(retry,{ key: open.key })).status,409);
  change('engineering-lead',namedLocal);
  assert.match(await (await send(rootPath)).text(), /Ollama · my-model/u);
  assert.equal((await send(retry,{ key: open.key })).status,409);
  change('engineering-lead',null);
  change('npc-writer',namedLocal);
  assert.equal(missions.catchUp.view(project,missing).key,open.key);
  change('npc-writer',null);
  if(chrome){
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    try{
      const page=await browser.newPage({viewport:{width:360,height:824},isMobile:true,hasTouch:true});
      const [name,value]=cookie.split('=');
      await page.context().addCookies([{name,value,url:origin}]);
      await page.goto(origin+rootPath+'#catch-up');
      const panel=page.locator('#catch-up');
      await panel.getByText('Read answer').tap();
      assert.ok((await panel.innerText()).includes(partial[1].answer));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await panel.getByText('Read answer').tap();
      await panel.getByRole('button',{name:'Draft for 1 missing specialist'}).tap();
      await page.getByRole('heading',{level:1,name:'Missing Canvas replies'}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }finally{await browser.close();}
  }
  const [draftA, draftB] = await Promise.all([post(retry, { key: open.key }), post(retry, { key: open.key })]);
  const roundPath = draftA.get('location');
  assert.equal(draftB.get('location'), roundPath);
  const round = roundPath.split('/').at(-1);
  assert.equal(missions.catchUp.view(project, missing).next, round);
  const gap = missions.details(project, round);
  assert.deepEqual(gap.tasks.map(t => t.specialist), ['Engineering Lead', studioLead.name]);
  assert.equal(gap.state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.equal(missions.canvasTeamSource(project, round), null);
  change('engineering-lead',sub);
  await authorize(base, round);
  assert.equal(JSON.parse(missions.details(project,round).tasks[0].input).specialistModel,undefined);
  change('engineering-lead',null);
  await drain();
  assert.deepEqual(missions.details(project, round).tasks.map(t => t.run_state), ['failed','failed']);
  const renewed = missions.catchUp.view(project, round);
  assert.equal(renewed.round, 2);
  assert.ok(renewed.key && renewed.key !== open.key);
  assert.equal((await send(roundPath + '/catch-up', { key: open.key })).status, 409);
  const resume = (await post(roundPath + '/catch-up', { key: renewed.key })).get('location');
  const resumed = resume.split('/').at(-1);
  engineeringReady = true;
  const retryAt = seen.length;
  await authorize(base, resumed);
  await drain();
  const restored = missions.details(project, resumed);
  const [answer, leadResult] = restored.tasks;
  assert.equal(leadResult.run_state, 'completed', leadResult.last_error ?? leadResult.answer);
  assert.equal(seen.length - retryAt, 2);
  assert.deepEqual(seen.at(-2).packet,seen[before].packet);
  assert.deepEqual(seen.at(-1).packet.canvasReply.replies.map(item => item.text), [answer.answer, partial[1].answer]);
  assert.match(await (await send(resume)).text(), /All 2 answers together/u);
  assert.deepEqual(missions.canvasTeamSource(project,resumed,answer.id).team.replies.map(t=>t.postId),
    [answer.id,partial[1].id]);
  assert.deepEqual(missions.details(project, missing).tasks.map(t=>t.run_state), ['failed','completed','failed']);
  assert.equal(missions.catchUp.view(project,resumed).key, undefined);
  const offers = replyOffers(store.conversation(project).recent);
  const selected = JSON.parse(offers.get(answer.id));
  const picks = selected.replies.map(r=>[r.id,0,r.stamp]);
  const db = new DatabaseSync(database,{readOnly:true});
  let combined;
  try { combined = selectedReplies(db,project,picks); }
  finally { db.close(); }
  assert.deepEqual(combined.selection.quotes.map(t=>t.postId), [partial[1].id,answer.id]);
  assert.equal(combined.selection.quotes[1].round,resumed);
  assert.equal(combined.selection.missionId,missing);
  engineeringReady = false;

  // A direct question can compare the whole team without first creating a
  // brief. Only the selected shared reply goes into a follow-up.
  const live = base + '/canvas';
  const direct = { askTeam: 'yes', scopeId: group.scopeId, id: randomUUID(), brief: 'How can we signal low tide?',
    revisionId: nextCut, source: 'revision', 'role-npc-writer': 'yes', 'role-qa-playtest-lead': 'yes', teamPlan: 'yes' };
  const prior = store.conversation(project).recent.length;
  assert.equal((await send(live, { ...direct, replyTo: privateTask.id })).status, 404);
  assert.equal((await send(live.replace(project, other), { askTeam: 'yes', id: randomUUID(), brief: direct.brief,
    'role-npc-writer': 'yes', scopeId: missions.scope(other).id, replyTo: qa.id })).status, 404);
  assert.equal(store.conversation(project).recent.length, prior);
  const posted = (await post(live, direct)).get('location');
  const directId = posted.split('/').at(-1);
  const directMission = missions.details(project, directId);
  assert.equal(directMission.state, 'draft');
  assert.equal(directMission.tasks.length, 3);
  assert.ok(!directMission.brief);
  assert.equal(await worker.tick(), false);
  assert.equal((await post(live, direct)).get('location'), posted);
  assert.equal((await send(live, { ...direct, revisionId: cut })).status, 409);
  assert.equal((await send(live, { ...direct, replyTo: qa.id })).status, 409);
  assert.equal((await send(live, { id: direct.id, brief: direct.brief })).status, 409);
  assert.equal(store.conversation(project).recent.filter(item => item.body === direct.brief).length, 1);
  assert.match(await (await send(posted)).text(), /Reopen question on New signal/u);
  await authorize(base, directId);
  await drain();
  const [firstReply, secondReply, options] = missions.details(project, directId).tasks;
  assert.equal(options.run_state, 'completed', options.last_error);
  assert.deepEqual(seen.at(-1).packet.canvasReply.replies.map(item => item.text), [firstReply.answer, secondReply.answer]);
  const again = { ...direct, teamPlan: 'no', 'role-qa-playtest-lead': 'no', id: randomUUID(), replyTo: firstReply.id,
    revisionId: cut, brief: 'How would that idea work in this earlier version?' };
  again.scopeId = missions.saveScope(project, { ...scope, mode: 'yolo' });
  await post(live, again);
  await drain();
  const last = seen.at(-1).packet;
  assert.equal(last.missionGoal, again.brief);
  assert.equal(last.sourcePost.text, firstReply.answer);
  assert.equal(last.sourcePost.precedingQuestion, direct.brief);
  assert.equal(last.sourcePost.previousView.revisionId, nextCut);
  assert.equal(last.canvasReference.revisionId, cut);
  assert.doesNotMatch(JSON.stringify(last), /Private note|Walk the route|Foreign project/u);
  assert.match(await (await send(live)).text(), /In reply to NPC Writer/u);
  const reviewer = { scopeId: again.scopeId, question: adviceQuestion, requestId: randomUUID(),
    'role-independent-evidence-reviewer': 'yes', checkAdvice: 'yes', designChoice: '1', testChoice: '1' };
  assert.equal((await send(privateSource, reviewer)).status, 404);
  assert.equal((await send(source, reviewer)).status, 400);
  assert.equal((await send(replySource, { ...reviewer, 'role-npc-writer': 'yes' })).status, 400);
  const reviewPath = (await post(replySource, reviewer)).get('location');
  assert.equal((await send(replySource, { ...reviewer, checkAdvice: 'no' })).status, 409);
  const oneReview = missions.details(project, reviewPath.split('/').at(-1));
  assert.equal(oneReview.tasks.length, 1);
  assert.equal(oneReview.state, 'ready');
  assert.equal(JSON.parse(oneReview.tasks[0].input).specialistWork.checkAdvice.recommendation, oneReview.canvasQuestion.source.body);
});
