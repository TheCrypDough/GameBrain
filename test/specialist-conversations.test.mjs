import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLibraryFiles, libraryReferenceLoader } from '../src/library-files.mjs';
import { leadReviewTeam } from '../src/lead-review.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const lmStudioGuideModel = process.env.GAMEBRAIN_TEST_SPECIALIST_GUIDE_LM_MODEL;
const liveGuideModel = lmStudioGuideModel || process.env.GAMEBRAIN_TEST_SPECIALIST_GUIDE_MODEL;
const alternateLmModel = process.env.GAMEBRAIN_TEST_SPECIALIST_GUIDE_ALTERNATE_LM_MODEL;

test('a live local specialist follows the guide version frozen for each question', {
  skip: !liveGuideModel && 'Configure a live Ollama or LM Studio guide test model.', timeout: 330_000
}, async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-live-guide-')));
  const store = openStudio(join(workspace, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ sourceDirectory: workspace, storageDirectory: join(workspace, 'library') });
  const { missions } = store;
  const tokenFile = lmStudioGuideModel && process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  const lmOptions = { address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN, key: tokenFile ? (await readFile(tokenFile, 'utf8')).trim() : undefined };
  const backend = lmStudioGuideModel
    ? createLmStudioModel({ model: liveGuideModel, ...lmOptions })
    : createOllamaBackend({ model: liveGuideModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN });
  const roleBackends = new Map();
  if (lmStudioGuideModel && alternateLmModel) roleBackends.set('alternate', createLmStudioModel({ model: alternateLmModel, ...lmOptions }));
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend, roleBackends,
      loadReference: libraryReferenceLoader(store.library, libraryFiles) }) });
  const accessKey = randomUUID();
  const studio = createStudioServer({ store, runner, accessKey, libraryFiles }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => studio.close(resolve));
    await runner.stop();
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  await once(studio, 'listening');
  const origin = `http://127.0.0.1:${studio.address().port}`;
  let cookie = '';
  async function post(path, fields) {
    const response = await fetch(origin + path, { method: 'POST', body: new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
    assert.equal(response.status, 303, await response.text());
    return response.headers;
  }
  cookie = (await post('/studio/sign-in', { key: accessKey })).get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Tidal Archive', media: 'game', creator: 'Studio', description: 'A quiet puzzle game.' });
  const base = `/studio/projects/${project}`;
  const writer = `${base}/team/npc-writer`;
  missions.saveScope(project, { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] });
  const codes = ['BRASS-ORCHARD-421', 'VELVET-COMET-876'];
  const drafts = [];
  let asset = '/studio/library/assets';
  for (const [index, code] of codes.entries()) {
    if (roleBackends.size) await post(`${writer}/model`, { modelId: index === 0 ? 'alternate' : '' });
    const label = `Edition ${index + 1}`;
    await writeFile(join(workspace, 'ritual.md'), `# Ritual reference\nThe approved archive ritual codename for this edition is ${code}.\n`);
    const headers = await post(index ? `${asset}/versions` : asset, { file: 'ritual.md', title: 'Ritual reference', label });
    const [assetPath, versionId] = headers.get('location').split('#version-');
    asset = assetPath;
    await post(`${asset}/versions/${versionId}/pin`, { projectId: project });
    if (drafts.length) await post(`${writer}/guides`, { operation: 'remove', versionId: drafts[0].versionId });
    await post(`${writer}/guides`, { operation: 'add', versionId });
    const id = randomUUID();
    await post(writer, { id, message: 'Return only the approved archive ritual codename from the guide for this question.' });
    const { mission_id: missionId } = missions.consultations.thread(project, 'npc-writer', 1).messages.find(message => message.id === id);
    drafts.push({ missionId, versionId });
  }

  const worker = createMissionWorker({ missions, runner, interval: 0 });
  assert.equal(await worker.tick(), false);
  for (const [index, { missionId, versionId }] of drafts.entries()) {
    const draft = missions.details(project, missionId);
    assert.equal(JSON.parse(draft.tasks[0].input).specialistGuides[0].id, versionId);
    await post(`${base}/missions/${missionId}/authorize`, { mode: 'mission', reviewed: draft.reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    const [completed] = missions.details(project, missionId).tasks;
    assert.equal(completed.run_state, 'completed', completed.answer ?? completed.last_error);
    assert.ok(completed.answer.includes(codes[index]), completed.answer);
    assert.ok(!completed.answer.includes(codes[1 - index]), completed.answer);
    assert.equal(completed.local_model, roleBackends.size && index === 0 ? alternateLmModel : liveGuideModel);
    assert.equal(completed.model_provider, lmStudioGuideModel ? 'LM Studio' : 'Ollama');
    assert.match(completed.model_digest, /^[a-f0-9]{64}$/u);
  }
  t.diagnostic(`The selected models returned the distinct codenames from their approved guide versions.`);
});

test('specialist conversations are scoped, persist across reopen and share only chosen replies with Canvas', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-specialist-test-')));
  const database = join(workspace, 'studio.sqlite');
  let store = openStudio(database);
  const storageDirectory = join(workspace, 'library');
  const libraryFiles = createLibraryFiles({ sourceDirectory: workspace, storageDirectory });
  const model = 'fixture-fiction:7b';
  const storyModel = 'fixture-story:3b';
  const logicModel = 'fixture-logic:4b';
  let logicDigest = 'd'.repeat(64);
  const accessKey = 'project-specialist-test-key';
  const calls = [];
  const modelServer = createServer(async (req, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/tags') return response.end(JSON.stringify({ models: [
      { name: model, size: 1, digest: 'b'.repeat(64) }, { name: storyModel, size: 1, digest: 'c'.repeat(64) },
      { name: logicModel, size: 1, digest: logicDigest }] }));
    if (req.url === '/api/show') {
      req.resume();
      return response.end(JSON.stringify({ details: { format: 'gguf' }, capabilities: ['completion'] }));
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    calls.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    response.end(JSON.stringify({ done: true, done_reason: 'stop',
      message: { role: 'assistant', content: `Specialist fixture reply ${calls.length}` } }));
  }).listen(0, '127.0.0.1');
  await once(modelServer, 'listening');
  let at = Date.now();
  const address = `http://127.0.0.1:${modelServer.address().port}`;
  const createBackend = name => createOllamaBackend({ model: name, address });
  const ollama = createLocalTextRunner({ jobs: store.ollamaJobs, backend: createBackend(model),
    roleBackends: new Map([['story', createBackend(storyModel)], ['logic', createBackend(logicModel)]]),
    loadReference: libraryReferenceLoader(store.library, libraryFiles), clock: () => at });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText: ollama });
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
  const projectFields = { title: 'Tidal Archive', media: 'game', creator: 'Studio', description: 'A quiet puzzle game.' };
  const one = store.createProject(projectFields);
  const two = store.createProject({ ...projectFields, title: 'Second archive' });
  const base = `/studio/projects/${one}`;
  const directory = `${base}/team`;
  const other = `/studio/projects/${two}/team/npc-writer`;
  const writer = `${directory}/npc-writer`;
  const guidePath = `${writer}/guides`;
  const engineer = `${directory}/npc-behavior-engineer`;
  assert.equal((await send(directory)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(guidePath, { operation: 'add', versionId: randomUUID() })).status, 401);
  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const roster = await (await send(directory)).text();
  for (const role of [...studioLeadership, ...specialistTeams.flatMap(team => [team.lead, ...team.specialists])]) {
    assert.ok(roster.includes(`href="${directory}/${role.id}"`), role.id);
  }
  const filtered = await (await send(`${directory}?q=Blender`)).text();
  assert.match(filtered, /Blender Build Specialist|Blender Camera and Shots Specialist/u);
  assert.doesNotMatch(filtered, /NPC Writer/u);
  assert.equal((await send(`${directory}/invented-role`)).status, 404);
  assert.equal((await send(`${writer}?page=0`)).status, 400);

  const { missions } = store;
  const scope = { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const brief = 'Protect the catalogue of the Tide Archive.';
  const briefId = store.postBrief(one, { id: randomUUID(), brief });
  const first = { id: randomUUID(), message: 'The archivist privately calls this ritual the salt orchard.' };
  const followUp = { id: randomUUID(), message: 'What was the ritual called?' };
  const firstGuide = 'Tie each ritual to an everyday object.';
  const secondGuide = 'Keep recurring rituals in the character journal.';
  await writeFile(join(workspace, 'voice.md'), firstGuide);
  const [asset, version] = (await post('/studio/library/assets', { title: 'Voice playbook', label: 'First', file: 'voice.md' })).split('#version-');
  const add = versionId => ({ operation: 'add', versionId });
  assert.equal((await send(guidePath, add(version))).status, 404);
  await post(`${asset}/versions/${version}/pin`, { projectId: one });
  assert.equal((await send(`${other}/guides`, add(version))).status, 404);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + writer);
      await page.getByText('Specialist guides', { exact: true }).click();
      await page.getByLabel('Guide version').selectOption(version);
      await page.getByRole('button', { name: 'Add guide' }).click();
      await page.getByRole('link', { name: 'Voice playbook · First' }).waitFor();
      await page.getByText('Specialist model', { exact: true }).tap();
      await page.getByLabel('Text model').selectOption('story');
      await page.getByRole('button', { name: 'Save specialist model' }).tap();
      await page.getByText('Model SHA-256', { exact: false }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally { await browser.close(); }
  } else {
    assert.equal(await post(guidePath, add(version)), `${writer}#specialist-guides`);
    await post(`${writer}/model`, { modelId: 'story' });
  }
  await post(guidePath, add(version));
  assert.deepEqual(missions.consultations.guides(one, 'npc-writer').map(guide => guide.id), [version]);
  assert.equal((await send(writer, first)).status, 409);
  missions.saveScope(one, scope);
  const decision = { id: randomUUID(), title: 'Archivist voice', outcome: 'accepted',
    direction: 'Use spare, direct sentences.', rationale: 'The archivist speaks while working.' };
  await post(`${base}/decisions`, decision);
  const firstLocation = await post(writer, first);
  const changedDecision = { ...decision, id: randomUUID(), direction: 'Use maritime expressions in spare sentences.' };
  await post(`${base}/decisions`, { ...changedDecision, supersedes: decision.id });
  assert.equal((await send(`${writer}/model`, { modelId: 'unregistered' })).status, 400);
  await post(`${writer}/model`, { modelId: 'logic' });
  await writeFile(join(workspace, 'voice.md'), secondGuide);
  const nextVersion = (await post(`${asset}/versions`, { label: 'Second', file: 'voice.md' })).split('#version-')[1];
  await post(`${asset}/versions/${nextVersion}/pin`, { projectId: one });
  await post(guidePath, { operation: 'remove', versionId: version });
  await post(guidePath, add(nextVersion));
  assert.equal(await post(writer, first), firstLocation);
  assert.equal((await send(writer, { ...first, message: 'Overwrite the existing question.' })).status, 409);
  await post(writer, followUp);
  const [firstSaved, secondSaved] = missions.consultations.thread(one, 'npc-writer', 1).messages;
  const firstMission = `${base}/missions/${firstSaved.mission_id}`;
  assert.equal((await send(`${writer}/${first.id}/share`, {})).status, 409);
  assert.match(await (await send(writer)).text(), /Awaiting approval/u);
  assert.doesNotMatch(await (await send(firstMission)).text(), /Add specialist task|Remove task/u);
  assert.match(await (await send(firstMission)).text(), /Specialist guide versions[\s\S]*Voice playbook · First/u);
  assert.match(await (await send(firstMission)).text(), /Ollama · fixture-story:3b/u);
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  for (const entry of [firstSaved, secondSaved]) {
    await post(`${base}/missions/${entry.mission_id}/authorize`, {
      mode: 'mission', reviewed: missions.details(one, entry.mission_id).reviewKey
    });
  }
  async function finishTask() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
    assert.equal(await worker.tick(), true);
    at += 4000;
  }
  await finishTask();
  await finishTask();
  assert.match(calls[0].messages[0].content, /NPC Writer.*Narrative & Worlds/u);
  assert.equal(JSON.parse(calls[0].messages[1].content).canvasBrief, brief);
  assert.deepEqual(JSON.parse(calls[0].messages[1].content).projectDecisions, [decision]);
  assert.deepEqual(JSON.parse(calls[1].messages[1].content).projectDecisions, [changedDecision]);
  assert.deepEqual(JSON.parse(calls[0].messages[1].content).guides, [{ title: 'Voice playbook', version: 'First', text: firstGuide }]);
  assert.deepEqual(JSON.parse(calls[1].messages[1].content).guides, [{ title: 'Voice playbook', version: 'Second', text: secondGuide }]);
  assert.deepEqual(JSON.parse(calls[1].messages[1].content).history, [
    { question: first.message, reply: 'Specialist fixture reply 1' }
  ]);
  assert.deepEqual(calls.slice(0, 2).map(call => call.model), [storyModel, logicModel]);
  assert.doesNotMatch(await (await send(base)).text(), /Specialist fixture reply|salt orchard/u);
  assert.equal((await send(`${engineer}/${followUp.id}/share`, {})).status, 404);
  assert.equal((await send(`${other}/${followUp.id}/share`, {})).status, 404);
  await post(`${writer}/${followUp.id}/share`, {});
  await post(`${writer}/${followUp.id}/share`, {});
  const canvas = await (await send(base)).text();
  assert.equal([...canvas.matchAll(/Specialist fixture reply 2/gu)].length, 1);
  assert.doesNotMatch(canvas, /Specialist fixture reply 1|salt orchard|What was the ritual called/u);
  assert.match(canvas, /Shared specialist reply/u);

  missions.saveScope(one, { ...scope, mode: 'yolo' });
  missions.saveScope(two, { ...scope, mode: 'yolo' });
  await post(engineer, { id: randomUUID(), message: 'Describe the decision states for a gate guard.' });
  await post(other, { id: randomUUID(), message: 'Sketch a greeting for a different character.' });
  await finishTask();
  await finishTask();
  assert.match(calls[2].messages[0].content, /NPC Behavior Engineer.*Engineering/u);
  for (const call of calls.slice(2)) {
    assert.equal(call.model, model);
    assert.deepEqual(JSON.parse(call.messages[1].content).history, []);
    assert.equal(JSON.parse(call.messages[1].content).guides, undefined);
  }
  missions.saveScope(one, scope);
  const work = await post(`${base}/missions`, { title: 'Write a greeting', goal: 'Introduce the archivist.' });
  await post(`${work}/tasks`, { specialist: 'NPC Writer', agentId: specialistConsultant.id, action: 'plan', instructions: 'Write the greeting.' });
  const authorizeWork = () => post(`${work}/authorize`, { mode: 'mission', reviewed: missions.details(one, work.split('/').at(-1)).reviewKey });
  await authorizeWork();
  await finishTask();
  assert.equal(calls[4].model, logicModel);
  assert.deepEqual(JSON.parse(calls[4].messages[1].content).guides, [{ title: 'Voice playbook', version: 'Second', text: secondGuide }]);
  const revoked = await post(writer, { id: randomUUID(), message: 'Use the current playbook.' });
  const last = missions.consultations.thread(one, 'npc-writer', 1).messages.at(-1);
  assert.ok(revoked.endsWith(last.id));
  await post(`${base}/missions/${last.mission_id}/authorize`, { mode: 'mission', reviewed: missions.details(one, last.mission_id).reviewKey });
  await writeFile(join(storageDirectory, nextVersion), 'Altered after approval.');
  await finishTask();
  assert.equal(missions.details(one, last.mission_id).tasks[0].run_state, 'failed');
  assert.equal(calls.length, 5);
  await writeFile(join(storageDirectory, nextVersion), secondGuide);
  store.library.unpin(one, nextVersion);
  assert.equal((await send(writer, { id: randomUUID(), message: 'Can I use an unpinned guide?' })).status, 409);
  await post(`${asset}/versions/${nextVersion}/pin`, { projectId: one });
  await post(writer, { id: randomUUID(), message: 'Describe the ritual as a single sentence.' });
  const drifted = missions.consultations.thread(one, 'npc-writer', 1).messages.at(-1);
  const driftedPath = `${base}/missions/${drifted.mission_id}`;
  const approvedDigest = logicDigest;
  logicDigest = 'e'.repeat(64);
  await post(`${driftedPath}/authorize`, { mode: 'mission', reviewed: missions.details(one, drifted.mission_id).reviewKey });
  await finishTask();
  const failed = missions.details(one, drifted.mission_id).tasks[0];
  assert.equal(failed.run_state, 'failed');
  assert.equal(failed.model_digest, approvedDigest);
  assert.equal(calls.length, 5);
  await post(`${writer}/model`, { modelId: '' });
  assert.equal(missions.consultations.modelReference(one, 'npc-writer'), undefined);
  await post(`${directory}/producer-coordinator/model`, { modelId: 'story' });
  const leadScopeId = missions.saveScope(one, { ...scope, agentIds: [...leadReviewTeam.map(role => role.id), specialistConsultant.id] });
  const lead = missions.draftLeadReview(one, { briefId, scopeId: leadScopeId,
    assignments: [{ number: 1, agentId: specialistConsultant.id, name: specialistConsultant.name, actions: ['plan'] }] });
  const [producerTask, directorTask] = missions.details(one, lead).tasks;
  assert.equal(JSON.parse(producerTask.input).specialistModel.model, storyModel);
  assert.equal(JSON.parse(directorTask.input).specialistModel, undefined);
  assert.ok(calls.every(call => !call.tools && !JSON.stringify(call).includes(workspace)));
  store.close();
  store = openStudio(database);
  assert.deepEqual(store.missions.consultations.guides(one, 'npc-writer').map(guide => guide.id), [nextVersion]);
  assert.equal(store.missions.consultations.modelReference(one, 'producer-coordinator').model, storyModel);
  assert.ok(store.missions.consultations.thread(one, 'npc-writer', 1).messages[1].shared_at);
  assert.deepEqual(store.conversation(one).recent.filter(post => post.role_id).map(post => post.body), ['Specialist fixture reply 2']);
});
