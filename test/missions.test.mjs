import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOpenBotClient } from '../src/openbot.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';

const projectFields = { title: 'Beacon', media: 'game', creator: 'Studio', description: 'Repair a signal.' };
const taskFields = { agentId: 'planner', action: 'plan', specialist: 'Producer', instructions: 'Write one acceptance check.' };
const missionFields = { title: 'Improve the tuning cue', goal: 'The selected channel gives feedback.' };
const accessKey = 'mission-test-local-key-only';

async function listen(servers, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

function stop(server) {
  return new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  });
}

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-mission-test-'));
  t.after(() => rm(directory, { recursive: true }));
  return realpath(directory);
}

function setup(store, workspace, mode = 'mission') {
  const projectId = store.createProject(projectFields);
  const { missions } = store;
  missions.saveScope(projectId, { workspace, mode, agentIds: ['planner'], actions: ['plan'] });
  return { missions, projectId };
}

function ready(missions, projectId, mode = 'mission') {
  const id = missions.create(projectId, missionFields);
  missions.addTask(projectId, id, taskFields);
  missions.authorize(projectId, id, mode, missions.details(projectId, id).reviewKey);
  return id;
}

test('sharing a title with a Canvas handoff does not make an ordinary task recoverable',async t=>{
  const db=openStudio(':memory:');
  try{
    const {missions,projectId}=setup(db,await fixture(t));
    for(const title of ['Crew handoff','Canvas team plan','Missing Canvas replies']){
      const id=missions.create(projectId,{...missionFields,title});
      missions.addTask(projectId,id,taskFields);
      assert.equal(missions.catchUp.view(projectId,id),undefined);
    }
  }finally{db.close();}
});

test('preserves v1 release tables and adds mission evidence during migration', async t => {
  const dir = await fixture(t);
  const path = join(dir, 'legacy.sqlite');
  const legacy = new DatabaseSync(path);
  legacy.exec(`
    CREATE TABLE project (id TEXT PRIMARY KEY, title TEXT, media TEXT, creator TEXT, description TEXT, created_at TEXT);
    INSERT INTO project VALUES ('legacy-project', 'Original title', 'film', 'Creator', 'Description', '2026-12-04');
    CREATE TABLE revision (id TEXT PRIMARY KEY, project_id TEXT, label TEXT, UNIQUE(project_id, id));
    INSERT INTO revision VALUES ('legacy-revision', 'legacy-project', 'First cut');
    CREATE TABLE release (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, revision_id TEXT NOT NULL, created_at TEXT NOT NULL,
      withdrawn_at TEXT, FOREIGN KEY (project_id, revision_id) REFERENCES revision(project_id, id), UNIQUE(project_id, id));
    INSERT INTO release (id, project_id, revision_id, created_at) VALUES ('legacy-release', 'legacy-project', 'legacy-revision', '2026-12-04');
    CREATE TABLE feedback (id TEXT PRIMARY KEY, release_id TEXT NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL);
    INSERT INTO feedback VALUES ('legacy-feedback', 'legacy-release', 'Legacy note', '2026-12-04');
    PRAGMA user_version = 1;
  `);
  legacy.close();
  const studio = openStudio(path);
  try {
    assert.equal(studio.project('legacy-project').title, 'Original title');
    assert.ok(studio.missions.create('legacy-project', missionFields));
  } finally {
    studio.close();
  }
  const migrated = new DatabaseSync(path);
  try {
    const revision = migrated.prepare('SELECT label, mission_id, web_download FROM revision WHERE id = ?').get('legacy-revision');
    assert.equal(revision.label, 'First cut');
    assert.equal(revision.mission_id, null);
    assert.equal(revision.web_download, 0);
    assert.equal(migrated.prepare('SELECT revision_id FROM release WHERE id = ?').get('legacy-release').revision_id, 'legacy-revision');
    assert.equal(migrated.prepare("SELECT note FROM feedback WHERE id = 'legacy-feedback'").get().note, 'Legacy note');
    assert.equal(migrated.prepare('SELECT count(*) AS count FROM feedback_followup').get().count, 0);
    assert.equal(migrated.prepare('SELECT count(*) AS count FROM listing_draft').get().count, 0);
    assert.equal(migrated.prepare('SELECT count(*) AS count FROM announcement_campaign').get().count, 0);
    assert.equal(migrated.prepare('SELECT count(*) AS count FROM release_experience_daily').get().count, 0);
    assert.equal(migrated.prepare('SELECT count(*) AS count FROM steam_campaign_report').get().count, 0);
    assert.equal(migrated.prepare('SELECT count(*) AS count FROM library_terrain').get().count, 0);
    assert.equal(migrated.prepare('SELECT count(*) AS count FROM library_city').get().count, 0);
    assert.equal(migrated.prepare('SELECT count(*) AS count FROM library_nedo').get().count, 0);
    assert.equal(migrated.prepare('SELECT count(*) AS count FROM library_environment').get().count, 0);
    assert.equal(migrated.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
  } finally {
    migrated.close();
  }
});

test('runs producer-to-engineering-to-QA through Studio and a local OpenBot contract server', async t => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-mission-http-')));
  const automation = join(directory, 'automation');
  await mkdir(automation);
  const scopePath = join(directory, 'project');
  await mkdir(scopePath);
  let store = openStudio(join(directory, 'studio.sqlite'));
  const servers = [];
  t.after(async () => {
    await Promise.all(servers.map(stop));
    try {
      store.close();
    } finally {
      await rm(directory, { recursive: true });
    }
  });
  let at = Date.now();
  let cookie = '';
  let status = 'running';
  const outbound = [];
  const reports = { planner: 'Playtest the channel cue.', builder: 'Build v0.2 contains the cue.', reviewer: 'The cue passed revision 0.2 QA.' };

  const openbot = await listen(servers, createServer(async (req, res) => {
    const output = (data, code = 200) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (req.headers.authorization !== 'Bearer synthetic-mission-token') return output({}, 401);
    if (req.url === '/v1/agents') return output(Object.keys(reports).map(id => ({ id, name: id })));
    const [, agent, route, id] = req.url.match(/^\/v1\/agents\/([^/]+)\/([^/]+)(?:\/([^/]+))?$/u) ?? [];
    if (!(agent in reports)) return output({}, 404);
    if (route === 'messages') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks));
      outbound.push({ agent, ...body });
      return output({ deliveries: [{ id: `delivery-${agent}`, recipientAgentId: agent, status: 'queued' }] }, 202);
    }
    if (route === 'pending') return output({
      prompts: [{ requestId: 'question-1' }], approvals: [{ requestId: 'approval-1' }], browserTakeovers: []
    });
    if (route === 'deliveries') return output({ id, status, answer: status === 'completed' ? reports[agent] : null });
    return output({}, 404);
  }));
  await writeFile(join(automation, 'url'), openbot);
  await writeFile(join(automation, 'token'), 'synthetic-mission-token');
  const runner = createOpenBotClient({ directory: automation });
  let studio = await listen(servers, createStudioServer({ store, accessKey, runner }));
  const post = (path, data) => fetch(studio + path, {
    method: 'POST', redirect: 'manual',
    body: new URLSearchParams(data), headers: { Origin: studio, Cookie: cookie }
  });
  const markup = async path => (await fetch(studio + path, { headers: { Cookie: cookie } })).text();
  const signIn = async () => {
    const response = await post('/studio/sign-in', { key: accessKey });
    cookie = response.headers.get('set-cookie').split(';')[0];
  };
  await signIn();
  const created = await post('/studio/projects', projectFields);
  const project = created.headers.get('location');
  const index = `${project}/missions`;
  const projectId = project.split('/').at(-1);
  const brief = 'Improve the tuning cue without replacing the first level. <Keep the original pacing.>';
  const briefId = randomUUID();
  const briefForm = { id: briefId, brief };
  assert.equal((await post(`${project}/conversation`, briefForm)).headers.get('location'), `${project}#brief-${briefId}`);
  assert.equal((await post(`${project}/conversation`, briefForm)).status, 303);
  assert.equal((await post(`${project}/conversation`, { ...briefForm, brief: 'Different text' })).status, 409);
  assert.equal(store.conversation(projectId).recent.length, 1);
  assert.match(await markup(project), /&lt;Keep the original pacing\.&gt;/);
  assert.match(await markup(`${index}?brief=${briefId}`), /&lt;Keep the original pacing\.&gt;/);
  const otherProjectId = store.createProject({ ...projectFields, title: 'Another private project' });
  const otherMissions = `/studio/projects/${otherProjectId}/missions`;
  assert.equal((await post(otherMissions, { ...missionFields, briefId })).status, 404);
  assert.doesNotMatch(await markup(`${otherMissions}?brief=${briefId}`), /original pacing/);
  assert.match(await markup(`${index}?agents=1`), /reviewer \(reviewer\)/);
  assert.equal((await post(`${index}/scope`, {
    workspace: scopePath, agents: 'planner,builder,reviewer', mode: 'mission',
    'allow-plan': 'yes', 'allow-build': 'yes', 'allow-test': 'yes'
  })).status, 303);
  const missionPath = (await post(index, { ...missionFields, briefId })).headers.get('location');
  const missionId = missionPath.split('/').at(-1);
  assert.match(await markup(missionPath), /Original project brief/);
  assert.match(await markup(missionPath), /<option value="Worldbuilding Specialist">/);
  assert.equal((await post(`${missionPath}/tasks`, taskFields)).status, 303);
  const staleKey = store.missions.details(projectId, missionId).reviewKey;
  assert.equal((await post(`${missionPath}/tasks`, { agentId: 'builder', action: 'build', specialist: 'Engineering', instructions: 'Build the cue.' })).status, 303);
  assert.equal((await post(`${missionPath}/tasks`, { agentId: 'reviewer', action: 'test', specialist: 'QA', instructions: 'Test the exact build independently.' })).status, 303);
  assert.match(await markup('/studio'), /Needs attention[\s\S]*Mission draft/u);
  let worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  assert.equal((await post(`${missionPath}/authorize`, { mode: 'mission', reviewed: staleKey })).status, 409);
  const reviewed = (await markup(missionPath)).match(/name="reviewed" value="([^"]+)"/u)[1];
  assert.equal((await post(`${missionPath}/authorize`, { mode: 'mission', reviewed })).status, 303);
  assert.equal((await post(`${missionPath}/tasks`, taskFields)).status, 409);
  await worker.tick();
  const [delivery] = store.studioOverview().active.rows;
  assert.equal(delivery.item_id, missionId);
  assert.equal(delivery.delivery_state, 'queued');
  assert.match(await markup('/studio'), /Active deliveries[\s\S]*Queued/u);
  at += 4000;
  await worker.tick();
  assert.deepEqual(outbound.map(({ agent }) => agent), ['planner']);
  assert.match(await markup(missionPath), /2 pending request/);
  assert.equal(store.studioOverview().active.rows.length, 0);
  const inbox = await markup('/studio?view=attention');
  assert.ok(inbox.includes(`href="${missionPath}#task-${delivery.task_id}"`));
  assert.match(inbox, /Specialist requests/u);
  assert.doesNotMatch(await markup('/studio?view=attention&q=Another'), /Specialist requests/u);

  // The first delivery stays on record across reopening the database.
  await stop(servers.pop());
  store.close();
  store = openStudio(join(directory, 'studio.sqlite'));
  studio = await listen(servers, createStudioServer({ store, accessKey, runner }));
  await signIn();
  worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  assert.equal(store.missions.details(projectId, missionId).tasks[0].delivery_id, 'delivery-planner');
  assert.equal(store.studioOverview().attention.rows[0].kind, 'requests');
  status = 'completed';
  for (let count = 0; count < 5; count++) {
    at += 4000;
    await worker.tick();
  }
  assert.deepEqual(outbound.map(({ agent }) => agent), ['planner', 'builder', 'reviewer']);
  assert.match(outbound[1].text, /Previous specialist report \(JSON string\): "Playtest the channel cue\."/u);
  assert.match(outbound[2].text, /Build v0\.2 contains the cue\./u);
  assert.equal(store.missions.details(projectId, missionId).complete, true);
  assert.equal(store.studioOverview().attention.rows.length, 0);
  const canvas = await markup(project);
  assert.match(canvas, /Improve the tuning cue without replacing the first level/);
  assert.match(canvas, /The cue passed revision 0.2 QA\./);
  assert.match(canvas, /Completed · 3 of 3 tasks complete/);
  assert.doesNotMatch(await markup(`/studio/projects/${otherProjectId}`), /original pacing|passed revision/);
  assert.equal(store.catalog().length, 0);
  const revision = store.addRevision(projectId, { label: '0.2', destination: 'browser', url: 'https://example.com/0.2', notes: 'Cue updated', missionId });
  assert.equal(store.projectDetails(projectId).revisions[0].mission_id, missionId);
  assert.match(await markup(project), /Open latest revision/);
  assert.throws(() => store.publish(projectId, revision), { status: 409 });
  assert.ok((await markup('/studio')).includes(`href="${project}#revision-${revision}"`));
  store.review(projectId, revision, { decision: 'accepted', reviewer: 'QA', evidence: 'Checked the saved revision.' });
  assert.equal(store.studioOverview().attention.rows.length, 0);
});

test('scoped YOLO respects pause, competing agent deliveries and an updated scope', async t => {
  const workspace = await fixture(t);
  const store = openStudio(':memory:');
  t.after(() => store.close());
  const { missions, projectId } = setup(store, workspace, 'yolo');
  const first = ready(missions, projectId, 'yolo');
  const second = ready(missions, projectId, 'yolo');
  const at = Date.now();
  const claim = missions.claim(at);
  assert.equal(claim.mission_id, first);
  assert.equal(missions.confirmSend(claim, at), true);
  missions.record(claim, { state: 'queued', deliveryId: 'delivery-planner', nextAt: at + 3000 }, at);
  assert.equal(missions.claim(at + 500), null);
  missions.setPaused(projectId, first, true);
  const sent = missions.claim(at + 4000);
  assert.equal(sent.kind, 'poll');
  missions.record(sent, { state: 'completed', answer: 'Plan.', nextAt: at + 8000 }, at + 4000);
  const held = missions.claim(at + 5000);
  assert.equal(held.mission_id, second);
  assert.equal(store.studioOverview().active.rows.length, 0);
  missions.saveScope(projectId, { workspace, mode: 'mission', agentIds: ['planner'], actions: ['plan'] });
  assert.equal(missions.confirmSend(held, at + 5100), false);
  assert.throws(() => missions.setPaused(projectId, first, false), { status: 409 });
  assert.equal(missions.claim(at + 9000), null);
});

test('retries the same request key after receipt loss and stops inside the OpenBot dedupe window', async t => {
  const workspace = await fixture(t);
  const store = openStudio(':memory:');
  t.after(() => store.close());
  const { missions, projectId } = setup(store, workspace);
  const id = ready(missions, projectId);
  const keys = [];
  let at = Date.now();
  const runner = {
    async queue({ requestId }) {
      keys.push(requestId);
      throw new Error('Connection dropped before receipt');
    }
  };
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  await worker.tick();
  at += 30_001;
  await worker.tick();
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
  at += 23 * 60 * 60 * 1000;
  assert.equal(await worker.tick(), false);
  assert.equal(keys.length, 2);
  const task = missions.details(projectId, id).tasks[0];
  assert.equal(task.run_state, 'uncertain');
  assert.equal(store.studioOverview().attention.rows[0].kind, 'unconfirmed');
  missions.closeUnconfirmed(projectId, id, task.id);
  assert.equal(missions.details(projectId, id).tasks[0].run_state, 'closed-unconfirmed');
  assert.equal(store.studioOverview().attention.rows.length, 0);
});

test('only independent workspaces can dispatch concurrently and an empty report holds the handoff', async t => {
  const directory = await fixture(t);
  const workspace = join(directory, 'game');
  const nested = join(workspace, 'assets');
  const independent = join(directory, 'game-two');
  await Promise.all([mkdir(nested, { recursive: true }), mkdir(independent)]);
  const store = openStudio(':memory:');
  t.after(() => store.close());
  const { missions, projectId } = setup(store, workspace);
  const first = ready(missions, projectId);
  for (const [path, agent] of [[nested, 'nested-agent'], [independent, 'other-agent']]) {
    const project = store.createProject(projectFields);
    missions.saveScope(project, { workspace: path, mode: 'mission', agentIds: [agent], actions: ['plan'] });
    const id = missions.create(project, missionFields);
    missions.addTask(project, id, { ...taskFields, agentId: agent });
    missions.authorize(project, id, 'mission', missions.details(project, id).reviewKey);
  }

  let at = Date.now();
  const calls = [];
  let plannerFinished = false;
  const runner = {
    async queue({ agentId }) {
      calls.push(agentId);
      return { deliveryId: `delivery-${agentId}`, status: 'queued' };
    },
    async delivery(agent, id) {
      if (agent === 'planner' && !plannerFinished) return { id, status: 'running' };
      return { id, status: 'completed', answer: agent === 'planner' ? null : 'Evidence.' };
    },
    async pending() {
      return { prompts: [], approvals: [], browserTakeovers: [] };
    }
  };
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  await worker.tick();
  at += 3000;
  await worker.tick();
  at += 3000;
  await worker.tick();
  assert.deepEqual(calls, ['planner', 'other-agent']);
  plannerFinished = true;
  at += 4000;
  await worker.tick();
  const task = missions.details(projectId, first).tasks[0];
  assert.equal(task.run_state, 'needs-evidence');
  assert.equal(store.studioOverview().attention.rows[0].kind, 'evidence');
  assert.equal(missions.details(projectId, first).complete, false);
  missions.resolveHandoff(projectId, first, task.id, 'Verified the recorded build in OpenBot.');
  assert.equal(missions.details(projectId, first).complete, true);
  assert.equal(store.studioOverview().attention.rows.length, 0);
  assert.throws(() => missions.resolveHandoff(projectId, first, task.id, 'Replace accepted evidence.'), { status: 409 });
  await worker.tick();
  await worker.tick();
  assert.deepEqual(calls, ['planner', 'other-agent', 'nested-agent']);
});
