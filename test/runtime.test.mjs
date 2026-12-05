import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { dispatchTask } from '../src/dispatch-task.mjs';
import { inspectProject } from '../src/inspect-project.mjs';
import { createOpenBotClient } from '../src/openbot.mjs';

async function scratch(t) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('discovers all four engine project descriptors without claiming editor verification', async t => {
  const root = await scratch(t);
  await mkdir(join(root, 'ProjectSettings'));
  await Promise.all([
    writeFile(join(root, 'Fixture.uproject'), '{"EngineAssociation":"5.6"}'),
    writeFile(join(root, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.0.28f1\n'),
    writeFile(join(root, 'project.godot'), 'config_version=5\n[application]\nconfig/features=PackedStringArray("4.3", "GL Compatibility")\n'),
    writeFile(join(root, 'package.json'), '{"dependencies":{"three":"^0.177.0"}}')
  ]);
  const result = await inspectProject(root);
  assert.deepEqual(result.profiles.map(profile => [profile.engine, profile.versionHint]), [
    ['unreal', '5.6'], ['unity', '6000.0.28f1'], ['godot', '4.3'], ['three', '^0.177.0']
  ]);
  assert.equal(result.liveEditorVerified, false);
});

test('keeps descriptor-free projects in the portable workflow', async t => {
  const root = await scratch(t);
  const result = await inspectProject(root);
  assert.deepEqual(result.profiles, []);
  assert.equal(result.portableWorkflow, true);
});

const task = { id: 'gameplay', agentId: 'studio-engine', action: 'build', instructions: 'Implement the approved movement test.' };
const workspace = 'C:/games/test-game';
const project = { id: 'test-game', workspace, executionMode: 'mission', executionScope: { workspace, actions: ['build'], agentIds: [task.agentId] } };
const mission = { id: 'test-mission', projectId: project.id, state: 'ready', tasks: [task] };

test('checks mission readiness, explicit authorization and scope before dispatch', async () => {
  const runner = { queue() { throw new Error('Unexpected request'); } };
  await assert.rejects(dispatchTask({ project, mission, taskId: task.id }, runner), /Approve the mission/);
  const automatic = { ...project, executionMode: 'yolo' };
  await assert.rejects(dispatchTask({ project: automatic, mission: { ...mission, tasks: [{ ...task, id: undefined }] } }, runner), /task ID is required/);
  const invalidScope = { ...project.executionScope, agentIds: task.agentId };
  await assert.rejects(dispatchTask({ project: { ...automatic, executionScope: invalidScope }, mission, taskId: task.id }, runner), /project scope/);
  await assert.rejects(dispatchTask({ project: automatic, mission: { ...mission, state: 'draft' }, taskId: task.id }, runner), /ready mission/);
  await assert.rejects(dispatchTask({ project: { ...automatic, workspace: 'C:/games/other' }, mission, taskId: task.id }, runner), /project scope/);
  const publishTask = { ...task, action: 'publish' };
  await assert.rejects(dispatchTask({ project: automatic, mission: { ...mission, tasks: [publishTask] }, taskId: task.id }, runner), /outside the production runner/);
});

test('talks to the OpenBot queue contract and preserves retry keys and delivery status', async t => {
  const root = await scratch(t);
  const requests = [];
  const pending = { prompts: [{ id: 'prompt-1' }], approvals: [{ id: 'approval-1' }], browserTakeovers: [{ id: 'takeover-1' }] };
  const server = createServer(async (request, response) => {
    const body = [];
    for await (const data of request) body.push(data);
    requests.push({ path: request.url, token: request.headers.authorization, body: body.length ? JSON.parse(Buffer.concat(body)) : null });
    const replies = {
      '/v1/agents': [200, [{ id: task.agentId, name: 'Engine Engineer' }]],
      [`/v1/agents/${task.agentId}/messages`]: [202, { deliveries: [{ id: 'delivery-1', recipientAgentId: task.agentId, status: 'queued' }] }],
      [`/v1/agents/${task.agentId}/deliveries/delivery-1`]: [200, { id: 'delivery-1', status: 'completed', answer: 'Build attached.' }],
      [`/v1/agents/${task.agentId}/pending`]: [200, pending]
    };
    const [status, payload] = replies[request.url] ?? [404, {}];
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(payload));
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  await once(server, 'listening');
  await Promise.all([writeFile(join(root, 'url'), `http://127.0.0.1:${server.address().port}`), writeFile(join(root, 'token'), 'local-test-token')]);
  const runner = createOpenBotClient({ directory: root });
  assert.equal((await runner.listAgents())[0].id, task.agentId);
  const input = { project, mission: { ...mission, approvedBy: 'owner' }, taskId: task.id };
  const first = await dispatchTask(input, runner);
  const retry = await dispatchTask(input, runner);
  const automatic = await dispatchTask({ ...input, project: { ...project, executionMode: 'yolo' }, mission }, runner);
  assert.equal(first.status, 'queued');
  assert.equal(first.requestId, retry.requestId);
  assert.equal(first.requestId, automatic.requestId);
  const next = await dispatchTask({ ...input, mission: { ...input.mission, tasks: [{ ...task, attempt: 2 }] } }, runner);
  assert.notEqual(first.requestId, next.requestId);
  assert.equal((await runner.delivery(task.agentId, first.deliveryId)).status, 'completed');
  assert.deepEqual(await runner.pending(task.agentId), pending);
  assert.equal(requests[1].body.clientMessageId, first.requestId);
  assert.ok(requests[1].body.text.includes(task.instructions));
  assert.ok(requests.every(request => request.token === 'Bearer local-test-token'));
});

test('rejects nonlocal addresses before sending OpenBot credentials', async t => {
  const root = await scratch(t);
  await Promise.all([writeFile(join(root, 'url'), 'https://example.com'), writeFile(join(root, 'token'), 'do-not-send')]);
  const runner = createOpenBotClient({ directory: root });
  await assert.rejects(runner.listAgents(), /local 127\.0\.0\.1 HTTP origin/);
});
