import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { openCodexStdio } from '../src/openbot-source/codex-stdio.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const nativeModel = process.env.GAMEBRAIN_TEST_OPENBOT_TEXT_MODEL;
const testModel = 'fixture-local:7b';
const fixtureDigest = 'e'.repeat(64);
const roles = [
  ['Producer', 'gamebrain-ollama-producer', 'plan', 'Design one onboarding check about restoring the relay.'],
  ['Game and Story Designer', 'gamebrain-ollama-design', 'plan', 'Build on the previous report. Write one unambiguous success cue.'],
  ['Marketing Specialist', 'gamebrain-ollama-marketing', 'prepare-marketing', 'Use the previous handoff to draft a one-sentence playtest invitation.']
];
const tuning = ['Godot Tuning Specialist', 'gamebrain-ollama-tuning', 'plan', 'Change pulses to 4 and leave channel at 7.'];

const simulatedCodex = `
  import assert from 'node:assert/strict';
  import { createInterface } from 'node:readline';
  const [endpoint, model, tamper] = process.argv.slice(1);
  let threadSettings;
  const emit = value => console.log(JSON.stringify(value));
  const success = (id, result) => emit({ id, result });
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method, params } = JSON.parse(line);
    if (method === 'initialize') success(id, {});
    else if (method === 'initialized') continue;
    else if (method === 'thread/start') {
      threadSettings = params;
      assert.equal(params.ephemeral, true);
      assert.equal(params.sandbox, 'read-only');
      assert.equal(params.approvalPolicy, 'never');
      success(id, { cwd: process.cwd(), model, modelProvider: 'gamebrain-local', approvalPolicy: 'never',
        sandbox: { type: 'readOnly', networkAccess: false }, thread: { id: 'scoped-thread', ephemeral: true } });
    } else if (method === 'turn/start') {
      assert.equal(threadSettings.cwd, process.cwd());
      const contents = params.input[0].text;
      const request = { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.GAMEBRAIN_CODEX_REVIEW_TOKEN },
        body: JSON.stringify({ model, tools: [{ type: 'function', name: 'UNAPPROVED_FUNCTION' }], input: [
          { role: 'developer', content: [{ type: 'input_text', text: 'UNAPPROVED_DEVELOPER_MESSAGE' }] },
          { role: 'user', content: [{ type: 'input_text', text: contents }] }
        ] }) };
      assert.equal((await fetch(endpoint, { method: 'POST' })).status, 401);
      const provider = await fetch(endpoint, request);
      assert.equal(provider.status, 200);
      const events = (await provider.text()).split('\\n').filter(line => line.startsWith('data: ')).map(line => JSON.parse(line.slice(6)));
      const report = events.find(event => event.type === 'response.completed').response.output[0].content[0].text;
      assert.equal((await fetch(endpoint, request)).status, 409);
      success(id, { turn: { id: 'scoped-turn', status: 'inProgress' } });
      emit({ method: 'item/completed', params: { threadId: 'scoped-thread', turnId: 'scoped-turn',
        item: { type: 'agentMessage', text: tamper === 'yes' ? 'Substituted report' : report } } });
      emit({ method: 'turn/completed', params: { threadId: 'scoped-thread', turn: { id: 'scoped-turn', status: 'completed' } } });
    } else assert.fail('Unexpected Codex request.');
  }
`;

async function exercise(t, live) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-openbot-task-')));
  const workspace = join(root, 'workspace-private');
  const scratchRoot = join(root, 'codex-work');
  await mkdir(workspace);
  await writeFile(join(workspace, 'gamebrain-godot.json'), JSON.stringify({
    tuning: { file: 'tuning.json', fields: {
      channel: { description: 'Relay target channel', choices: [3, 7] },
      pulses: { description: 'Pulses needed to win', min: 3, max: 5 }
    } }
  }));
  await writeFile(join(workspace, 'tuning.json'), '{"channel":7,"pulses":3}');
  const model = live ? nativeModel : testModel;
  const native = live && createOllamaBackend({ model });
  const calls = [];
  const installedDigest = native ? native.installedDigest : async () => fixtureDigest;
  const backend = { provider: 'ollama', model, installedDigest,
    async complete(request) {
      assert.equal(request.digest, await installedDigest());
      assert.ok(request.signal instanceof AbortSignal);
      const packet = JSON.stringify(request.messages);
      assert.ok(!packet.includes(workspace) && !packet.includes('UNAPPROVED'));
      assert.equal(request.messages.length, 2);
      calls.push(request);
      if (live) return native.complete(request);
      const content = request.format ? JSON.stringify({ values: { channel: 7, pulses: 4 }, reason: 'Extend the puzzle by one pulse.' })
        : 'Work product ' + calls.length;
      return { complete: true, message: { role: 'assistant', content } };
    }
  };
  let isolatedTurns = 0;
  let tamper = false;
  const transport = createOpenBotTextBackend({ backend, scratchRoot,
    executable: live ? process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE : process.execPath,
    open(executable, args, options) {
      isolatedTurns++;
      assert.ok(!options.cwd.startsWith(workspace));
      assert.equal(options.env.CODEX_HOME, join(options.cwd, 'codex'));
      assert.equal(options.env.OPENAI_API_KEY, undefined);
      if (live) return openCodexStdio(executable, args, options);
      const url = args.flatMap(arg => /base_url="(http:\/\/127\.0\.0\.1:\d+\/v1)"/u.exec(arg)?.[1] ?? [])[0];
      return openCodexStdio(executable, ['--input-type=module', '-e', simulatedCodex, url + '/responses', model, tamper ? 'yes' : 'no'], options);
    }
  });
  const store = openStudio(':memory:');
  let clock = Date.now();
  const localText = createLocalTextRunner({ backend: transport, jobs: store.ollamaJobs, clock: () => clock });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, localText });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const key = 'gamebrain-openbot-text-test-key';
  const studio = createStudioServer({ store, runner, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    await worker.stop();
    await runner.stop();
    await new Promise(resolve => studio.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(studio, 'listening');
  const origin = 'http://127.0.0.1:' + studio.address().port;
  let cookie;
  const send = (path, fields) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(cookie && { Cookie: cookie }) }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const login = await send('/studio/sign-in', { key });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Relay', creator: 'GameBrain', media: 'game', description: 'Restore the signal.' });
  const index = '/studio/projects/' + project + '/missions';
  const agents = [...roles, tuning].map(item => item[1]).join(', ');
  const scoped = await send(index + '/scope', { workspace, agents, mode: 'mission', 'allow-plan': 'yes', 'allow-prepare-marketing': 'yes' });
  assert.equal(scoped.status, 303, await scoped.text());
  const available = await (await send(index + '?agents=1')).text();
  assert.match(available, /Local Game and Story Designer/u);

  async function runTeam(title, slots) {
    const draft = await send(index, { title, goal: 'Prepare the next Relay playtest.' });
    assert.equal(draft.status, 303, await draft.text());
    const path = draft.headers.get('location');
    const id = path.split('/').at(-1);
    for (const [specialist, agentId, action, instructions] of slots) {
      const added = await send(path + '/tasks', { specialist, agentId, action, instructions });
      assert.equal(added.status, 303, await added.text());
    }
    assert.equal(await worker.tick(), false);
    const reviewed = store.missions.details(project, id).reviewKey;
    const ready = await send(path + '/authorize', { mode: 'mission', reviewed });
    assert.equal(ready.status, 303, await ready.text());
    for (let step = 0; step < slots.length * 2; step++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      clock += 4000;
    }
    return { path, tasks: store.missions.details(project, id).tasks };
  }

  const team = await runTeam('Relay playtest handoffs', roles);
  assert.equal(isolatedTurns, 3);
  assert.equal(calls.length, 3);
  for (const task of team.tasks) {
    assert.equal(task.run_state, 'completed', task.answer);
    assert.equal(task.local_model, model);
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    assert.equal(task.model_digest, await installedDigest());
  }
  assert.equal(JSON.parse(calls[1].messages[1].content).previousReport, team.tasks[0].answer);
  assert.equal(JSON.parse(calls[2].messages[1].content).previousReport, team.tasks[1].answer);
  assert.equal(store.marketing.source(project, team.tasks[2].id).answer, team.tasks[2].answer);
  assert.match(await (await send(team.path)).text(), /OpenBot transport \/ Ollama local model/u);
  const proposal = await runTeam('Structured Godot tuning handoff', [tuning]);
  assert.equal(proposal.tasks[0].run_state, 'completed', proposal.tasks[0].answer);
  assert.deepEqual(JSON.parse(proposal.tasks[0].tuning_proposal).after, { channel: 7, pulses: 4 });
  assert.ok(calls[3].format.properties.values);
  assert.deepEqual(await readdir(scratchRoot), []);

  if (!live) {
    tamper = true;
    const substituted = await runTeam('Substituted report', [roles[0]]);
    assert.equal(substituted.tasks[0].run_state, 'failed');
    assert.match(substituted.tasks[0].answer, /did not match the authorized local model delivery/u);
    assert.deepEqual(await readdir(scratchRoot), []);
  }
}

test('embedded Studio teams retain approved handoffs, structured proposals and transport provenance', t => exercise(t, false));
test('native Codex and Ollama run separate Studio specialist turns through the OpenBot transport', {
  skip: !nativeModel && 'Set GAMEBRAIN_TEST_OPENBOT_TEXT_MODEL to an installed Ollama model.', timeout: 180_000
}, t => exercise(t, true));
