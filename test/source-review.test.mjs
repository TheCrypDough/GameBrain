import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { openCodexStdio } from '../src/openbot-source/codex-stdio.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createSourceReviewRunner, sourceSpecialist } from '../src/source-review.mjs';
import { applySourceChange, restoreSourceChange, sourceChangeProposal } from '../src/source-changes.mjs';
import { listSourceFolder, sourceReviewLimits } from '../src/source-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const fakeModel = 'editor-fixture:7b';
const source = 'func next_channel(current: int) -> int:\n\treturn (current + 1) % 4\n';
const browserSource = 'export const nextChannel = current => (current + 1) % 4;\n';
const secret = 'UNSELECTED_SOURCE_FIXTURE';

test('file picker bounds metadata and omits hidden, generated, empty and oversized files', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-source-picker-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const exact = sourceReviewLimits.bytes;
  for (const folder of ['.git', 'node_modules', 'Dist', 'levels']) await mkdir(join(root, folder));
  for (const [name, bytes] of [['.private.json', 8], ['empty.md', 0], ['large.gd', exact + 1], ['asset.png', 1],
    ['logic.gd', exact], ['level & lighting.js', 3]]) await writeFile(join(root, name), 'x'.repeat(bytes));
  assert.deepEqual(await listSourceFolder(root), { folder: '', truncated: false, entries: [
    { name: 'levels', folder: true }, { name: 'level & lighting.js', bytes: 3 }, { name: 'logic.gd', bytes: exact }] });
  for (let i = 0; i < 257; i++) await writeFile(join(root, 'levels', i + '.json'), '{}');
  const limited = await listSourceFolder(root, 'levels');
  assert.equal(limited.truncated, true);
  assert.equal(limited.entries.length, 256);
});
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
      if (review.proposeChange) {
        assert.match(review.question, /five channels/);
        assert.deepEqual(review.files, [{ path: 'scenes/controls.mjs', source: ${JSON.stringify(browserSource)} }]);
      } else {
        assert.equal(review.question, 'What happens after channel three?');
        assert.deepEqual(review.files, [{ path: 'scenes/controls.gd', source: ${JSON.stringify(source)} }]);
      }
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
      const text = review.proposeChange ? JSON.stringify({ summary: 'Cycle through five channels.', before: '% 4',
        after: scenario === 'invalid-syntax' ? '% )' : '% 5', check: 'Confirm channel 4 wraps to 0.' })
        : 'Channel 3 wraps to 0. Verify with a later build.';
      send({ method: 'item/completed', params: { threadId, turnId, item: { type: 'agentMessage', text } } });
      send({ method: 'turn/completed', params: { threadId, turn: { id: scenario === 'mismatch' ? 'other-turn' : turnId, status: 'completed' } } });
    } else assert.fail('Unexpected request');
  }
`;

async function exercise(t, live) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-source-review-')));
  const workspace = join(root, 'project');
  const scene = join(workspace, 'scenes', 'controls.gd');
  const browserFile = join(workspace, 'scenes', 'controls.mjs');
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
    const proposal = request.url === '/api/chat';
    if (!live && !proposal && request.url !== '/v1/responses') {
      if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ name: model, size: 10, digest }] }));
      if (request.url === '/api/show') return response.end(JSON.stringify({ details: { format: 'gguf' }, capabilities: ['completion'] }));
      response.writeHead(404).end();
      return;
    }
    try {
      assert.ok(['/api/tags', '/api/show', '/api/chat', '/v1/responses'].includes(request.url));
      assert.equal(request.headers.authorization, undefined);
      const body = parts.length ? Buffer.concat(parts) : undefined;
      if (proposal || request.url === '/v1/responses') {
        const packet = JSON.parse(body);
        forwarded.push(packet);
        assert.equal(packet.model, model);
        assert.deepEqual(packet.tools ?? [], []);
        if (proposal) {
          assert.deepEqual(packet.messages.map(message => message.role), ['system', 'user']);
          assert.deepEqual(packet.format.required, ['summary', 'before', 'after', 'check']);
          assert.equal(packet.format.additionalProperties, false);
          assert.equal(packet.options.temperature, 0);
        } else assert.equal(packet.input.length, 1);
        const content = JSON.stringify(proposal ? packet.messages : packet.input);
        assert.ok(/scenes\/controls\.(gd|mjs)/u.test(content) && content.includes('(current + 1) % 4'));
        assert.ok(!content.includes(secret));
      }
      if (!live) {
        if (proposal) {
          const content = JSON.stringify({ summary: 'Cycle through five channels.', before: '% 4',
            after: scenario === 'invalid-syntax' ? '% )' : '% 5', check: 'Confirm channel 4 wraps to 0.' });
          const message = { role: 'assistant', content,
            ...(scenario === 'upstream-tool' && { tool_calls: [{ function: { name: 'sample_tool' } }] }) };
          return response.end(JSON.stringify({ done: true, done_reason: 'stop', message }));
        }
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
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web-builds') });
  const browserBuild = createBrowserBuildRunner({ jobs: store.browserBuildJobs, studioState: root, scratchRoot: join(root, 'browser-work'), webBuilds });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, sourceReview, browserBuild });
  const key = 'source-review-fixture-studio-key';
  const studio = createStudioServer({ store, runner, accessKey: key, webBuilds });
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
  await writeFile(browserFile, browserSource);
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
  const picker = path + '/files';
  assert.equal((await send(picker, {})).status, 409);
  for (const owner of [project, other]) store.missions.saveScope(owner, { workspace, mode: 'mission', agentIds: [sourceSpecialist.id], actions: ['plan'] });
  const scopeId = store.missions.scope(project).id;
  const browse = folder => send(picker, { scopeId, folder });
  assert.equal((await send(picker)).status, 405);
  assert.equal((await send(picker, {})).status, 409);
  assert.equal((await send(picker.replace(project, other), { scopeId })).status, 409);
  assert.equal((await send(path, { ...input, scopeId: randomUUID() })).status, 409);
  for (const folder of ['../outside', '.git', 'node_modules', 'scenes/..', '/scenes', 'C:\\temp', 'scenes//nested']) {
    assert.equal((await browse(folder)).status, 400);
  }
  assert.equal((await browse('external')).status, 409);
  assert.equal((await browse('scenes/controls.gd')).status, 409);
  assert.deepEqual(await (await browse('')).json(), { folder: '', truncated: false, entries: [
    { name: 'scenes', folder: true }, { name: 'unselected.md', bytes: Buffer.byteLength(secret) }] });
  assert.deepEqual(await (await browse('scenes')).json(), { folder: 'scenes', truncated: false, entries: [
    { name: 'controls.gd', bytes: Buffer.byteLength(source) }, { name: 'controls.mjs', bytes: Buffer.byteLength(browserSource) }] });
  assert.equal(launches, 0);
  assert.deepEqual(forwarded, []);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM && !live) {
    const levels = join(workspace, 'levels');
    await mkdir(levels);
    for (let i = 0; i < 10; i++) await writeFile(join(levels, 'Scene ' + i + '.gd'), source);
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const tab = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await tab.context().addCookies([{ name, value, url: origin }]);
      await tab.goto(origin + path + '?finding=' + finding);
      const toggle = tab.getByText('Browse project files', { exact: true });
      await toggle.tap();
      const choose = name => tab.getByRole('button', { name }).tap();
      await choose(/^levels Folder/u);
      const filter = tab.getByRole('searchbox', { name: 'Filter this folder' });
      await filter.fill('scene 7');
      await filter.press('Enter');
      assert.equal(await tab.getByRole('button', { name: /^Scene /u }).count(), 1);
      assert.equal(await tab.getByRole('button', { name: /^Scene 7\.gd/u }).isVisible(), true);
      await choose(/^Up one folder/u);
      await choose(/^scenes Folder/u);
      await choose(/^Up one folder/u);
      await choose(/^scenes Folder/u);
      await choose(/^controls\.gd /u);
      await toggle.tap();
      await choose(/^controls\.mjs /u);
      assert.equal(await tab.getByLabel('Relative paths').inputValue(), 'scenes/controls.gd\nscenes/controls.mjs');
      await tab.getByLabel('Propose one edit').check();
      await toggle.tap();
      await choose(/^controls\.gd /u);
      await tab.getByText('A proposed edit uses one file. Clear the other paths first.').waitFor();
      assert.equal(await tab.getByLabel('Relative paths').inputValue(), 'scenes/controls.gd\nscenes/controls.mjs');
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally {
      await browser.close();
      await rm(levels, { recursive: true });
    }
  }
  const page = await (await send(`${path}?finding=${finding}`)).text();
  assert.match(page, /The channel wraps[\s\S]*Playtest 1/u);
  assert.match(await (await send(`${base}/missions?agents=1`)).text(), /gamebrain-codex-source-review/u);
  assert.equal((await send(`/studio/projects/${other}/workbench/source-review`, input)).status, 404);
  assert.equal((await send(path, { ...input, paths: 'external/private.md' })).status, 409);
  assert.equal((await send(path, { ...input, paths: '../outside/private.md' })).status, 400);

  let at = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  async function draft(fields = input) {
    const response = await send(path, fields);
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

  const requestEdit = { ...input, paths: 'scenes/controls.mjs', proposeChange: 'yes',
    question: 'Use five channels. Replace exactly `% 4` with `% 5` in controls.mjs. Return that one replacement.' };
  assert.equal((await send(path, { ...requestEdit, paths: 'scenes/controls.mjs\nscenes/controls.gd' })).status, 400);
  const proposed = await draft(requestEdit);
  const proposeTask = await dispatch(proposed);
  assert.equal(proposeTask.run_state, 'completed', proposeTask.answer);
  const change = JSON.parse(proposeTask.source_change);
  assert.equal(change.file.path, 'scenes/controls.mjs');
  assert.ok(change.before.includes('% 4'));
  assert.ok(change.after.includes('% 5'));
  assert.equal(browserSource.replace(change.before, change.after), browserSource.replace('% 4', '% 5'));
  assert.equal(await readFile(browserFile, 'utf8'), browserSource);
  const applyEndpoint = `${proposed}/tasks/${proposeTask.id}/source-change`;
  assert.equal((await send(applyEndpoint, {})).status, 409);
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [sourceSpecialist.id], actions: ['plan', 'improve'] });
  async function draftApplication(endpoint) {
    const response = await send(endpoint, {});
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const apply = await draftApplication(applyEndpoint);
  assert.equal(await draftApplication(applyEndpoint), apply);
  assert.match(await (await send(apply)).text(), /Exact source replacement[\s\S]*% 4[\s\S]*% 5/u);
  assert.equal(await worker.tick(), false);
  assert.equal(await readFile(browserFile, 'utf8'), browserSource);
  const applied = await dispatch(apply);
  assert.equal(applied.run_state, 'completed', applied.answer);
  assert.match(applied.answer, /JavaScript syntax passed/u);
  const changedSource = await readFile(browserFile, 'utf8');
  assert.equal(changedSource, browserSource.replace('% 4', '% 5'));
  assert.equal(createHash('sha256').update(changedSource).digest('hex'), change.resultHash);
  const modifiedModule = await import(pathToFileURL(browserFile));
  assert.deepEqual([modifiedModule.nextChannel(3), modifiedModule.nextChannel(4)], [4, 0]);
  assert.equal(forwarded.length, 2, 'Applying an approved proposal needs no other model call.');
  assert.equal(store.workbench.details(project, finding).missions[0].complete, 1);
  assert.deepEqual(await readdir(join(workspace, 'scenes')), ['controls.gd', 'controls.mjs']);
  if (live) {
    return;
  }

  await mkdir(join(workspace, 'node_modules', 'vite', 'bin'), { recursive: true });
  await writeFile(join(workspace, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/vite': { version: '1.0.0' } } }));
  await writeFile(join(workspace, 'node_modules', 'vite', 'package.json'), '{"name":"vite","version":"1.0.0","type":"module"}');
  await writeFile(join(workspace, 'node_modules', 'vite', 'bin', 'vite.js'), `
    import { mkdir, readFile, writeFile } from 'node:fs/promises';
    import { join } from 'node:path';
    const output = process.argv.at(-1);
    await mkdir(output);
    await writeFile(join(output, 'index.html'), '<h1>Linked browser build</h1>');
    await writeFile(join(output, 'controls.mjs'), await readFile('scenes/controls.mjs'));
  `);
  store.missions.saveScope(project, { workspace, mode: 'mission',
    agentIds: [sourceSpecialist.id, browserBuildSpecialist.id], actions: ['plan', 'improve', 'build'] });
  const buildEndpoint = `${apply}/tasks/${applied.id}/browser-build`;
  const linkedBuild = await dispatch(await draftApplication(buildEndpoint));
  assert.equal(linkedBuild.run_state, 'failed');
  assert.match(linkedBuild.answer, /regular project source file at external/u);
  await rm(join(workspace, 'external'));
  const buildDraft = await draftApplication(buildEndpoint);
  assert.equal(await draftApplication(buildEndpoint), buildDraft);
  assert.match(await (await send(buildDraft)).text(), new RegExp(change.resultHash, 'u'));
  const buildTask = await dispatch(buildDraft);
  assert.equal(buildTask.run_state, 'completed', buildTask.answer);
  const receipt = store.browserBuildJobs.get(project, buildTask.delivery_id);
  assert.equal(receipt.build.provenance.from.file.sha256, change.resultHash);
  assert.equal(receipt.build.provenance.from.missionId, apply.split('/').at(-1));
  assert.equal(store.missions.details(project, receipt.mission_id).workbenchFinding.finding_id, finding);
  const staleBuild = await draftApplication(buildEndpoint);
  await writeFile(browserFile, browserSource);
  const rejectedBuild = await dispatch(staleBuild);
  assert.equal(rejectedBuild.run_state, 'failed');
  assert.match(rejectedBuild.answer, /changed file no longer matches the completed source edit/u);
  assert.equal(store.browserBuildJobs.list(project).length, 1);

  const undoEndpoint = `${apply}/tasks/${applied.id}/undo-source`;
  const undoFields = { reason: 'Restore the original four-channel loop.' };
  assert.equal((await fetch(origin + undoEndpoint, { method: 'POST', redirect: 'manual', headers: { Origin: origin },
    body: new URLSearchParams(undoFields) })).status, 401);
  assert.equal((await send(undoEndpoint.replace(project, other), undoFields)).status, 404);
  assert.equal((await send(`${proposed}/tasks/${proposeTask.id}/undo-source`, undoFields)).status, 404);
  assert.equal((await send(undoEndpoint, { reason: '' })).status, 400);
  async function draftUndo() {
    const response = await send(undoEndpoint, undoFields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const staleUndo = await draftUndo();
  const newerSource = `${changedSource}\n// A newer edit from the project editor.\n`;
  await writeFile(browserFile, newerSource);
  const declined = await dispatch(staleUndo);
  assert.equal(declined.run_state, 'failed');
  assert.match(declined.answer, /working file differs from the applied edit/u);
  assert.equal(await readFile(browserFile, 'utf8'), newerSource);
  await writeFile(browserFile, changedSource);
  let undo;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + apply);
      await page.getByText('Undo this edit', { exact: true }).click();
      await page.getByRole('textbox', { name: 'Undo reason' }).fill(undoFields.reason);
      await page.getByRole('button', { name: 'Draft undo mission' }).click();
      await page.getByRole('heading', { name: 'Restore the original source' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      undo = new URL(page.url()).pathname;
    } finally { await browser.close(); }
  } else undo = await draftUndo();
  assert.equal(await draftUndo(), undo);
  assert.match(await (await send(undo)).text(), /Restore the original source[\s\S]*% 5[\s\S]*% 4[\s\S]*Originally applied edit/u);
  assert.equal(await worker.tick(), false);
  assert.equal(await readFile(browserFile, 'utf8'), changedSource);
  const restored = await dispatch(undo);
  assert.equal(restored.run_state, 'completed', restored.answer);
  assert.equal(await readFile(browserFile, 'utf8'), browserSource);
  const restoredModule = await import(pathToFileURL(browserFile).href + '?restored');
  assert.equal(restoredModule.nextChannel(3), 0);
  assert.equal(JSON.parse(restored.applied_source).sha256, change.file.sha256);
  assert.equal(forwarded.length, 2, 'Undo and rebuild reuse approved bytes without a new model call.');
  const rebuilt = await dispatch(await draftApplication(`${undo}/tasks/${restored.id}/browser-build`));
  assert.equal(rebuilt.run_state, 'completed', rebuilt.answer);
  const restoredBuild = store.browserBuildJobs.get(project, rebuilt.delivery_id);
  assert.equal(restoredBuild.build.provenance.from.file.sha256, change.file.sha256);
  assert.equal(store.missions.details(project, restoredBuild.mission_id).workbenchFinding.finding_id, finding);
  const repeated = await dispatch(await draftUndo());
  assert.equal(repeated.run_state, 'completed', repeated.answer);
  assert.match(repeated.answer, /already matches the original file/u);
  assert.deepEqual(await readdir(join(workspace, 'scenes')), ['controls.gd', 'controls.mjs']);

  await writeFile(browserFile, browserSource);
  scenario = 'invalid-syntax';
  const invalidProposal = await draft(requestEdit);
  const invalidTask = await dispatch(invalidProposal);
  assert.equal(invalidTask.run_state, 'completed');
  const invalid = await dispatch(await draftApplication(`${invalidProposal}/tasks/${invalidTask.id}/source-change`));
  assert.equal(invalid.run_state, 'failed');
  assert.match(invalid.answer, /did not pass the syntax check/u);
  assert.equal(await readFile(browserFile, 'utf8'), browserSource);
  assert.deepEqual(await readdir(join(workspace, 'scenes')), ['controls.gd', 'controls.mjs']);

  const stale = await draftApplication(applyEndpoint);
  const thirdParty = `${browserSource}\n// New work from the editor.\n`;
  await writeFile(browserFile, thirdParty);
  const staleEdit = await dispatch(stale);
  assert.equal(staleEdit.run_state, 'failed');
  assert.match(staleEdit.answer, /source file changed after the proposal/u);
  assert.equal(await readFile(browserFile, 'utf8'), thirdParty);
  assert.equal(launches, 3);
  scenario = 'success';

  const changed = await draft();
  await writeFile(scene, source.replace('% 4', '% 5'));
  assert.match((await dispatch(changed)).answer, /project files changed/u);
  assert.equal(launches, 3);
  await writeFile(scene, source);
  const staleModel = await draft();
  digest = 'b'.repeat(64);
  assert.match((await dispatch(staleModel)).answer, /local model changed/u);
  assert.equal(launches, 3);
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
  await writeFile(browserFile, browserSource);
  const toolProposal = await dispatch(await draft(requestEdit));
  assert.equal(toolProposal.run_state, 'failed');
  assert.match(toolProposal.answer, /no completed source review/u);
  assert.equal(launches, 7);
  assert.deepEqual(await readdir(scratchRoot), []);
}

test('exact replacements reject ambiguous source and preserve UTF-8 BOM and Windows line endings', () => {
  const ans = JSON.stringify({ summary: 'Expand the channel set.', before: 'wrap(4)\nreset()', after: 'wrap(5)\nreset()', check: 'Change channel.' });
  const text = '\uFEFFsetup()\r\nwrap(4)\r\nreset()\r\n';
  const expected = text.replace('wrap(4)', 'wrap(5)');
  const proposal = sourceChangeProposal({ source: text, file: { path: 'controls.mjs' } }, ans).data.sourceChange;
  assert.equal(proposal.line, 2);
  assert.equal(proposal.after, 'wrap(5)\r\nreset()');
  assert.equal(proposal.resultHash, createHash('sha256').update(expected).digest('hex'));
  assert.throws(() => sourceChangeProposal({ source: text.repeat(2), file: { path: 'controls.mjs' } }, ans), /match exactly once/u);
});

test('a reformatted JSON proposal can anchor one verified value in the original file', () => {
  const source = '{\r\n  "channel": 7,\r\n  "pulses": 3\r\n}\r\n';
  const selected = { source, file: { path: 'tuning.json' } };
  const input = { summary: 'Use four pulses.', before: '{"channel":7,"pulses":3}',
    after: '{"channel":7,"pulses":4}', check: 'Restore the relay with four pulses.' };
  const { data: { sourceChange } } = sourceChangeProposal(selected, JSON.stringify(input));
  assert.equal(sourceChange.before, '  "pulses": 3\r');
  assert.equal(sourceChange.after, '  "pulses": 4\r');
  assert.equal(sourceChange.resultHash, createHash('sha256').update(source.replace('"pulses": 3', '"pulses": 4')).digest('hex'));
  const compact = sourceChangeProposal(selected, JSON.stringify({ ...input, before: '"pulses":3', after: '"pulses":4' }));
  assert.deepEqual(compact.data.sourceChange, sourceChange);
  assert.throws(() => sourceChangeProposal(selected, JSON.stringify({ ...input, before: '{"channel":5,"pulses":3}' })), /match exactly once/u);
  assert.throws(() => sourceChangeProposal(selected, JSON.stringify({ ...input, after: '{"channel":5,"pulses":4}' })), /match exactly once/u);
});

test('undo reconstructs exact deleted and repeated text with a BOM and CRLF', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-undo-source-')));
  t.after(() => rm(workspace, { recursive: true }));
  const path = 'controls.gd';
  const file = join(workspace, path);
  const original = '\uFEFF# Relayé\r\n\tfast() original() fast()\r\n';
  for (const after of ['', 'fast()']) {
    const sha256 = createHash('sha256').update(original).digest('hex');
    const metadata = { path, sha256, bytes: Buffer.byteLength(original) };
    const answer = { summary: 'Change the original step.', before: 'original()', after, check: 'Inspect the step.' };
    const { data: { sourceChange: change } } = sourceChangeProposal({ source: original, file: metadata }, JSON.stringify(answer));
    await writeFile(file, original, { mode: 0o751 });
    await applySourceChange(workspace, change);
    assert.equal(await readFile(file, 'utf8'), original.replace(answer.before, after));
    const restored = await restoreSourceChange(workspace, change);
    assert.deepEqual(restored.data.sourceApplied.file, metadata);
    assert.deepEqual(await readFile(file), Buffer.from(original));
  }
});

test('linked source review runs a correlated, tool-free OpenBot transport turn', t => exercise(t, false));
test('native Codex App Server reviews puzzle source through installed local Ollama',
  { skip: !nativeModel, timeout: 150_000 }, t => exercise(t, true));
