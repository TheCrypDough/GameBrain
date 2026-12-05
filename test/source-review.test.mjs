import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { openCodexStdio } from '../src/openbot-source/codex-stdio.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createSourceReviewRunner, sourceSpecialist } from '../src/source-review.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const fakeModel = 'editor-fixture:7b';
const source = 'func next_channel(current: int) -> int:\n\treturn (current + 1) % 4\n';
const secret = 'UNSELECTED_SOURCE_FIXTURE';
const sourceHash = createHash('sha256').update(source).digest('hex');
const nativeModel = process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL;
const appServer = `
  import assert from 'node:assert/strict';
  import { createInterface } from 'node:readline';
  const scenario = process.argv[1];
  const endpoint = process.argv[2] + '/responses';
  const model = '${fakeModel}';
  const threadId = 'source-fixture';
  const turnId = 'turn-fixture';
  function send(value) { console.log(JSON.stringify(value)); }
  for await (const line of createInterface({ input: process.stdin })) {
    const { method, id, params } = JSON.parse(line);
    if (method === 'initialize') send({ id, result: {} });
    else if (method === 'initialized') continue;
    else if (method === 'thread/start') {
      assert.equal(params.cwd, process.cwd());
      assert.equal(params.sandbox, 'read-only');
      assert.equal(params.approvalPolicy, 'never');
      assert.equal(params.ephemeral, true);
      send({ id, result: { cwd: process.cwd(), model, modelProvider: 'gamebrain-local', sandbox: { type: 'readOnly', networkAccess: false },
        approvalPolicy: 'never', thread: { ephemeral: true, id: threadId } } });
    } else if (method === 'turn/start') {
      assert.equal(params.threadId, threadId);
      assert.equal(params.input.length, 1);
      const review = JSON.parse(params.input[0].text);
      assert.equal(review.question, 'What happens after channel three?');
      assert.deepEqual(review.files, [{ path: 'scenes/controls.gd', source: ${JSON.stringify(source)} }]);
      assert.equal(review.finding.title, 'The channel wraps');
      assert.ok(!line.includes('${secret}'));
      const request = { model, tools: [{ type: 'function', name: 'sample_tool' }],
        input: [{ role: 'developer', content: [{ type: 'input_text', text: 'Omitted internal instruction.' }] },
          { role: 'user', content: [{ type: 'input_text', text: params.input[0].text }] }] };
      const approved = { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.GAMEBRAIN_CODEX_REVIEW_TOKEN },
        body: JSON.stringify(request) };
      assert.equal((await fetch(endpoint, { method: 'POST' })).status, 401);
      assert.equal((await fetch(endpoint, { ...approved, body: JSON.stringify({ ...request, input: [] }) })).status, 409);
      assert.equal((await fetch(endpoint, approved)).status, scenario === 'upstream-tool' ? 502 : 200);
      assert.equal((await fetch(endpoint, approved)).status, 409);
      send({ id, result: { turn: { id: turnId, status: 'inProgress' } } });
      if (scenario === 'upstream-tool') {
        send({ method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'failed' } } });
        continue;
      }
      if (scenario === 'tool') {
        send({ method: 'item/started', params: { threadId, turnId, item: { type: 'commandExecution' } } });
      }
      send({ method: 'item/completed', params: { threadId, turnId, item: { type: 'agentMessage', text: 'Channel 3 wraps to 0. Verify with a later build.' } } });
      send({ method: 'turn/completed', params: { threadId, turn: { id: scenario === 'mismatch' ? 'other-turn' : turnId, status: 'completed' } } });
    } else assert.fail('Unexpected request');
  }
`;

async function exercise(t, live) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-source-review-')));
  const workspace = join(root, 'project');
  const scene = join(workspace, 'scenes', 'controls.gd');
  const outside = join(root, 'outside');
  const scratchRoot = join(root, 'review-work');
  const model = live ? nativeModel : fakeModel;
  let digest = 'a'.repeat(64);
  let scenario = 'success';
  let launches = 0;
  const forwarded = [];
  const ollama = createServer(async (request, response) => {
    const parts = [];
    for await (const chunk of request) parts.push(chunk);
    if (!live && request.url !== '/v1/responses') {
      if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ name: model, size: 10, digest }] }));
      if (request.url === '/api/show') return response.end(JSON.stringify({ details: { format: 'gguf' }, capabilities: ['completion'] }));
      response.writeHead(404).end();
      return;
    }
    try {
      assert.ok(['/api/tags', '/api/show', '/v1/responses'].includes(request.url));
      assert.equal(request.headers.authorization, undefined);
      const body = parts.length ? Buffer.concat(parts) : undefined;
      if (request.url === '/v1/responses') {
        const packet = JSON.parse(body);
        forwarded.push(packet);
        assert.equal(packet.model, model);
        assert.deepEqual(packet.tools ?? [], []);
        assert.equal(packet.input.length, 1);
        const content = JSON.stringify(packet.input);
        assert.ok(content.includes('scenes/controls.gd') && content.includes('(current + 1) % 4'));
        assert.ok(!content.includes(secret));
      }
      if (!live) {
        const event = scenario === 'upstream-tool' ? { type: 'response.output_item.added', item: { type: 'function_call' } }
          : { type: 'response.completed', response: { output: [{ type: 'message' }] } };
        return response.writeHead(200, { 'Content-Type': 'text/event-stream' }).end(`data: ${JSON.stringify(event)}\n\n`);
      }
      const result = await fetch(`http://127.0.0.1:11434${request.url}`, { method: request.method, redirect: 'error', body,
        signal: AbortSignal.timeout(110_000), headers: body ? { 'Content-Type': 'application/json' } : {} });
      response.writeHead(result.status, { 'Content-Type': result.headers.get('content-type') ?? 'application/json' });
      if (result.body) Readable.fromWeb(result.body).pipe(response);
      else response.end();
    } catch (error) {
      t.diagnostic(error.message);
      response.writeHead(500).end();
    }
  });
  ollama.listen(0, '127.0.0.1');
  await once(ollama, 'listening');
  const store = openStudio(':memory:');
  const address = `http://127.0.0.1:${ollama.address().port}`;
  const sourceReview = createSourceReviewRunner({ jobs: store.sourceReviewJobs, scratchRoot, model, address,
    executable: live ? process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE : process.execPath,
    open(executable, args, options) {
      launches++;
      assert.ok(args.includes('shell_tool') && args.includes('unified_exec') && args.includes('multi_agent'));
      const [baseUrl] = args.flatMap(item => /base_url="(http:\/\/127\.0\.0\.1:\d+\/v1)"/u.exec(item)?.[1] ?? []);
      assert.match(baseUrl, /^http:\/\/127\.0\.0\.1:/u);
      assert.notEqual(baseUrl, `${address}/v1`);
      assert.ok(options.env.GAMEBRAIN_CODEX_REVIEW_TOKEN);
      assert.equal(options.env.CODEX_HOME, join(options.cwd, 'codex'));
      assert.ok(!options.cwd.startsWith(workspace));
      assert.equal(options.env.OPENAI_API_KEY, undefined);
      return live ? openCodexStdio(executable, args, options)
        : openCodexStdio(executable, ['--input-type=module', '-e', appServer, scenario, baseUrl], options);
    }
  });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, sourceReview });
  const key = 'source-review-fixture-studio-key';
  const studio = createStudioServer({ store, runner, accessKey: key });
  t.after(async () => {
    if (studio.listening) await new Promise(resolve => studio.close(resolve));
    await runner.stop();
    await new Promise(resolve => ollama.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(join(workspace, 'scenes'), { recursive: true });
  await mkdir(outside);
  await writeFile(scene, source);
  await writeFile(join(workspace, 'unselected.md'), secret);
  await writeFile(join(outside, 'private.md'), secret);
  await symlink(outside, join(workspace, 'external'), process.platform === 'win32' ? 'junction' : 'dir');
  studio.listen(0, '127.0.0.1');
  await once(studio, 'listening');
  const origin = `http://127.0.0.1:${studio.address().port}`;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
    headers: { Origin: origin, Cookie: cookie }, body: fields && new URLSearchParams(fields) });
  const login = await send('/studio/sign-in', { key });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Channel relay', media: 'game', creator: 'Fixture', description: 'An original game fixture.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = `/studio/projects/${project}`;
  const finding = randomUUID();
  const revision = store.addRevision(project, { label: 'Playtest 1', notes: 'Recorded observation.', destination: 'browser', url: 'http://localhost:4000/' });
  store.workbench.add(project, revision, { id: finding, title: 'The channel wraps', observed: 'Channel 3 changes to 0.', expected: 'Confirm the intended sequence.' }, null);
  const path = `${base}/workbench/source-review`;
  const input = { findingId: finding, paths: 'scenes/controls.gd', question: 'What happens after channel three?' };
  assert.equal((await send(path, input)).status, 409);
  for (const owner of [project, other]) store.missions.saveScope(owner, { workspace, mode: 'mission', agentIds: [sourceSpecialist.id], actions: ['plan'] });
  const page = await (await send(`${path}?finding=${finding}`)).text();
  assert.match(page, /The channel wraps[\s\S]*Playtest 1/u);
  assert.match(await (await send(`${base}/missions?agents=1`)).text(), /gamebrain-codex-source-review/u);
  assert.equal((await send(`/studio/projects/${other}/workbench/source-review`, input)).status, 404);
  assert.equal((await send(path, { ...input, paths: 'external/private.md' })).status, 409);
  assert.equal((await send(path, { ...input, paths: '../outside/private.md' })).status, 400);

  let at = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  async function draft() {
    const response = await send(path, input);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  async function dispatch(missionPath) {
    const missionId = missionPath.split('/').at(-1);
    const reviewed = store.missions.details(project, missionId).reviewKey;
    assert.equal((await send(`${missionPath}/authorize`, { mode: 'mission', reviewed })).status, 303);
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
    assert.equal(await worker.tick(), true);
    return store.missions.details(project, missionId).tasks[0];
  }
  const first = await draft();
  const preview = await (await send(first)).text();
  assert.match(preview, new RegExp(sourceHash, 'u'));
  assert.match(preview, /Source Workbench finding/u);
  assert.doesNotMatch(preview, /func next_channel/u);
  assert.equal(await worker.tick(), false);
  assert.equal(launches, 0);
  const finished = await dispatch(first);
  assert.equal(finished.run_state, 'completed', finished.answer);
  assert.equal(finished.model_provider, 'Codex / Ollama');
  assert.match(finished.answer, /\b(?:0|zero)\b/iu);
  assert.equal(await readFile(scene, 'utf8'), source);
  assert.deepEqual(await readdir(scratchRoot), []);
  assert.equal(store.workbench.details(project, finding).missions[0].complete, 1);
  assert.ok(store.conversation(project).recent.some(post => post.author === sourceSpecialist.name && post.body === finished.answer));
  assert.equal(forwarded.length, 1, 'Exactly one approved data packet reached Ollama.');
  if (live) {
    return;
  }

  const changed = await draft();
  await writeFile(scene, source.replace('% 4', '% 5'));
  assert.match((await dispatch(changed)).answer, /project files changed/u);
  assert.equal(launches, 1);
  await writeFile(scene, source);
  const staleModel = await draft();
  digest = 'b'.repeat(64);
  assert.match((await dispatch(staleModel)).answer, /local model changed/u);
  assert.equal(launches, 1);
  for (const mode of ['tool', 'mismatch']) {
    scenario = mode;
    const failed = await dispatch(await draft());
    assert.equal(failed.run_state, 'failed');
    assert.match(failed.answer, /unexpected protocol message or action request/u);
  }
  scenario = 'upstream-tool';
  const upstream = await dispatch(await draft());
  assert.equal(upstream.run_state, 'failed');
  assert.match(upstream.answer, /no completed source review/u);
  assert.equal(launches, 4);
  assert.deepEqual(await readdir(scratchRoot), []);
}

test('linked source review runs a correlated, tool-free OpenBot transport turn', t => exercise(t, false));
test('native Codex App Server reviews puzzle source through installed local Ollama',
  { skip: !nativeModel, timeout: 150_000 }, t => exercise(t, true));
