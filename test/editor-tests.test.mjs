import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { createEditorTestRunner, evaluateUnityReport, evaluateUnrealReport } from '../src/editor-tests.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { sourceChangeProposal } from '../src/source-changes.mjs';
import { readSelected } from '../src/source-files.mjs';
import { sourceSpecialist } from '../src/source-review.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const suite = 'Studio.Gameplay';
const unityReport = `<?xml version="1.0"?><test-run result="Passed" total="1" passed="1" failed="0"><test-suite>
  <test-case fullname="${suite}.Smoke" result="Passed" />
</test-suite></test-run>`;
const unrealReport = {
  succeeded: 0, succeededWithWarnings: 1, failed: 0, notRun: 0, inProcess: 0,
  tests: [{ fullTestPath: `${suite}.Smoke`, state: 'Success', warnings: 1, errors: 0 }]
};

test('requires non-empty and passing reports for the exact selected suite', () => {
  assert.deepEqual(evaluateUnityReport(unityReport, suite), { passed: 1, warnings: 0 });
  assert.deepEqual(evaluateUnrealReport(JSON.stringify(unrealReport), suite), { passed: 1, warnings: 1 });
  assert.throws(() => evaluateUnityReport(unityReport.replace('total="1"', 'total="0"'), suite), /non-empty passing run/u);
  assert.throws(() => evaluateUnityReport(unityReport.replace('failed="0"', 'failed=""'), suite), /invalid counts/u);
  assert.throws(() => evaluateUnityReport(unityReport.slice(0, -11), suite), /complete NUnit test report/u);
  assert.throws(() => evaluateUnityReport(unityReport, 'Different.Suite'), /configured test suite/u);
  assert.throws(() => evaluateUnrealReport(JSON.stringify({ ...unrealReport, notRun: 1 }), suite), /non-empty passing run/u);
  assert.throws(() => evaluateUnrealReport(JSON.stringify(unrealReport), 'Different.Suite'), /configured automation suite/u);
});

test('runs documented editor commands through missions and privately attaches their reports', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain editor test-')));
  const outputRoot = join(root, 'engine evidence');
  const unityPath = join(root, 'Unity.exe');
  const unrealPath = join(root, 'Engine', 'Binaries', 'Win64', 'UnrealEditor-Cmd.exe');
  const fixture = join(root, 'editor.mjs');
  const store = openStudio(':memory:');
  const accessKey = 'editor-report-fixture-key';
  let at = Date.now();
  const commands = [];
  await mkdir(join(root, 'Engine', 'Build'), { recursive: true });
  await mkdir(join(root, 'Engine', 'Binaries', 'Win64'), { recursive: true });
  await Promise.all([writeFile(unityPath, ''), writeFile(unrealPath, ''),
    writeFile(join(root, 'Engine', 'Build', 'Build.version'), '{"MajorVersion":5,"MinorVersion":9,"PatchVersion":1}')]);
  await writeFile(fixture, `
    import { writeFile } from 'node:fs/promises';
    import { join } from 'node:path';
    const [engine, ...args] = process.argv.slice(2);
    if (args[0] === '-version') console.log('6000.3.8f1');
    else if (engine === 'unity') await writeFile(args[args.indexOf('-testResults') + 1], ${JSON.stringify(unityReport)});
    else await writeFile(join(args.find(arg => arg.startsWith('-ReportExportPath=')).slice(18), 'index.json'),
      ${JSON.stringify(JSON.stringify(unrealReport))});
  `);
  const runners = Object.fromEntries(Object.entries({ unity: unityPath, unreal: unrealPath }).map(([engine, executable]) => [engine,
    createEditorTestRunner({ engine, executable, outputRoot, jobs: store[`${engine}Jobs`], clock: () => at,
      execute(file, args, options) {
        commands.push({ engine, file, args });
        return run(process.execPath, [fixture, engine, ...args], options);
      } })
  ]));
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ...runners });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  const server = createStudioServer({ store, runner, accessKey });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  function send(path, body, authenticated = true) {
    return fetch(origin + path, { method: body ? 'POST' : 'GET', body: body && new URLSearchParams(body),
      headers: { Origin: origin, Cookie: authenticated ? cookie : '' }, redirect: 'manual' });
  }
  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const { missions } = store;
  const projectFields = { title: 'Editor sample', media: 'game', creator: 'GameBrain', description: 'Editor reports.' };
  const wrongProject = store.createProject(projectFields);

  for (const engine of ['unity', 'unreal']) {
    const workspace = join(root, `${engine} project`);
    await mkdir(workspace);
    if (engine === 'unity') {
      await mkdir(join(workspace, 'ProjectSettings'));
      await writeFile(join(workspace, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.3.8f1\n');
      await writeFile(join(workspace, 'gamebrain-unity.json'), JSON.stringify({ testPlatform: 'EditMode', testSuite: suite }));
    } else {
      await writeFile(join(workspace, 'Project Sample.uproject'), '{"EngineAssociation":"5.9"}');
      await writeFile(join(workspace, 'gamebrain-unreal.json'), JSON.stringify({ project: 'Project Sample.uproject', editorVersion: '5.9.1', testSuite: suite }));
    }
    const project = store.createProject(projectFields);
    const route = `/studio/projects/${project}`;
    const agentId = `gamebrain-${engine}`;
    assert.match(await (await send(`${route}/missions?agents=1`)).text(), new RegExp(agentId, 'u'));
    missions.saveScope(project, { workspace: await realpath(workspace), mode: 'mission', agentIds: [agentId], actions: ['test'] });
    const mission = missions.create(project, { title: `Run ${engine} checks`, goal: 'Verify the selected suite.' });
    missions.addTask(project, mission, { agentId, action: 'test', specialist: 'QA', instructions: 'Run the declared editor checks.' });
    assert.equal(await worker.tick(), false);
    missions.authorize(project, mission, 'mission', missions.details(project, mission).reviewKey);
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
    assert.equal(await worker.tick(), true);
    const [completed] = store.editorTests.list(project);
    assert.ok(completed, missions.details(project, mission).tasks[0].answer);
    assert.equal(completed.evidence.engine, engine);
    assert.equal(completed.evidence.passed, 1);
    assert.equal(completed.evidence.warnings, engine === 'unreal' ? 1 : 0);
    const artifact = join(completed.output_directory, completed.evidence.reportFile);
    const report = await readFile(artifact);
    const revision = { label: '0.1', destination: 'store', url: 'https://example.test/game', notes: 'Reviewed editor evidence.', editorTestId: completed.id };
    assert.equal((await send(`/studio/projects/${wrongProject}/revisions`, revision)).status, 404);
    await writeFile(artifact, Buffer.concat([report, Buffer.from('\n')]));
    assert.equal((await send(`${route}/revisions`, revision)).status, 409);
    await writeFile(artifact, report);
    assert.equal((await send(`${route}/revisions`, revision)).status, 303);
    const [saved] = store.projectDetails(project).revisions;
    assert.equal(saved.mission_id, mission);
    assert.match(await (await send(route)).text(), /editor tests · 1 passed/u);
    assert.ok(saved.editorTest.sha256);
    assert.equal((await send(`${route}/revisions/${saved.id}/publish`, {})).status, 409);
    store.review(project, saved.id, { decision: 'accepted', reviewer: 'QA', evidence: 'Verified release.' });
    const release = store.publish(project, saved.id);
    assert.doesNotMatch(await (await send(`/releases/${release}/export`, null, false)).text(), /Studio\.Gameplay|editorTest/u);

    const wrongVersion = missions.create(project, { title: 'Reject another editor version', goal: 'Use the installed project version.' });
    if (engine === 'unity') await writeFile(join(workspace, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.3.9f1\n');
    else await writeFile(join(root, 'Engine', 'Build', 'Build.version'), '{"MajorVersion":5,"MinorVersion":9,"PatchVersion":2}');
    missions.addTask(project, wrongVersion, { agentId, action: 'test', specialist: 'QA', instructions: 'Run the declared editor checks.' });
    missions.authorize(project, wrongVersion, 'mission', missions.details(project, wrongVersion).reviewKey);
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
    assert.equal(await worker.tick(), true);
    const rejected = missions.details(project, wrongVersion).tasks[0];
    assert.equal(rejected.run_state, 'failed');
    assert.match(rejected.answer, /editor recorded by the project/u);
  }
  assert.deepEqual(commands.map(command => command.engine), ['unity', 'unity', 'unity', 'unreal']);
  assert.deepEqual(commands[0].args, ['-version']);
  assert.equal(commands[1].args[commands[1].args.indexOf('-testPlatform') + 1], 'EditMode');
  assert.ok(commands[1].args.includes('-runTests'));
  assert.deepEqual(commands[2].args, ['-version']);
  assert.ok(commands[3].args.includes(`-ExecCmds=Automation RunTest ${suite};Quit`));
  assert.ok(commands[3].args[0].endsWith('Project Sample.uproject'));
});

test('approved Unity and Unreal repairs preserve the project and replay the pinned suite', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain editor repair-')));
  const state = join(root, 'studio');
  const outputRoot = join(state, 'editor-tests');
  await mkdir(state);
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  const unityPath = join(root, 'Unity.exe');
  const engineRoot = join(root, 'Engine');
  const unrealPath = join(engineRoot, 'Binaries', 'Host', 'UnrealEditor-Cmd');
  await mkdir(join(engineRoot, 'Build'), { recursive: true });
  await mkdir(join(engineRoot, 'Binaries', 'Host'), { recursive: true });
  await Promise.all([
    writeFile(unityPath, ''), writeFile(unrealPath, ''),
    writeFile(join(engineRoot, 'Build', 'Build.version'), '{"MajorVersion":5,"MinorVersion":9,"PatchVersion":1}')
  ]);
  const sourceNames = { unity: 'Assets/Relay.cs', unreal: 'Source/Relay.cpp' };
  const stagedCompiles = new Set();
  const alteredSuites = new Set();
  const fixture = join(root, 'report.mjs');
  await writeFile(fixture, `
    import { readFile, writeFile } from 'node:fs/promises';
    import { join } from 'node:path';
    const [engine, source, folder, changed] = process.argv.slice(2);
    const passed = (await readFile(source, 'utf8')).includes('pulses = 4');
    const name = '${suite}.' + (changed === 'yes' ? 'Other' : 'Smoke');
    if (engine === 'unity') {
      const status = passed ? 'Passed' : 'Failed';
      await writeFile(join(folder, 'results.xml'),
        '<test-run result="' + status + '" total="1" passed="' + Number(passed) + '" failed="' + Number(!passed) + '"><test-suite>' +
        '<test-case fullname="' + name + '" result="' + status + '">' +
        (passed ? '' : '<failure><message><![CDATA[Expected 4 pulses]]></message></failure>') + '</test-case></test-suite></test-run>');
    } else {
      await writeFile(join(folder, 'index.json'), JSON.stringify({
        succeeded: Number(passed), succeededWithWarnings: 0, failed: Number(!passed), notRun: 0, inProcess: 0,
        tests: [{ fullTestPath: name, state: passed ? 'Success' : 'Fail', warnings: 0, errors: Number(!passed),
          entries: passed ? [] : [{ event: { type: 'Error', message: 'Expected 4 pulses' } }] }]
      }));
    }
    process.exitCode = passed ? 0 : 2;
  `);
  const runners = Object.fromEntries(Object.entries({ unity: unityPath, unreal: unrealPath }).map(([engine, executable]) => [
    engine, createEditorTestRunner({ engine, executable, outputRoot, studioState: state, jobs: store[`${engine}Jobs`],
      async execute(file, args, options) {
        if (args[0] === '-version') return { stdout: '6000.3.8f1', stderr: '' };
        assert.match(options.cwd, /\.editor-work-/u);
        if (file !== executable) {
          assert.equal(engine, 'unreal');
          assert.match(args.join(' '), /RelayEditor.*Development.*-Project=.*Relay\.uproject/u);
          stagedCompiles.add(options.cwd);
          return { stdout: '', stderr: '' };
        }
        if (engine === 'unreal') {
          assert.ok(stagedCompiles.has(options.cwd), 'The same staged source must compile before automation.');
          assert.equal(await readFile(join(options.cwd, 'GamePlugins', 'Local', 'fixture.txt'), 'utf8'), 'Pinned dependency.');
        }
        const folder = engine === 'unity' ? join(args[args.indexOf('-testResults') + 1], '..')
          : args.find(arg => arg.startsWith('-ReportExportPath=')).slice(18);
        return run(process.execPath, [fixture, engine, join(options.cwd, sourceNames[engine]), folder,
          alteredSuites.has(engine) ? 'yes' : 'no'], options);
      } })
  ]));
  const sourceReview = {
    ...createLocalWorker({ jobs: store.sourceReviewJobs, async perform(job) {
      const { files, repair } = job.input.sourceReview;
      assert.match(JSON.stringify(repair), /Expected 4 pulses/u);
      const [selected] = await readSelected(job.workspace, [files[0].path], true);
      const pulses = repair.tried.length ? 4 : 5;
      return sourceChangeProposal(selected, JSON.stringify({ before: 'pulses = 3', after: `pulses = ${pulses}`,
        summary: `Use ${pulses} pulses.`, check: 'Run the original suite.' }));
    } }),
    async ready() { return true; },
    validate() {},
    async draft(workspace, { paths, question }) {
      const [selected] = await readSelected(workspace, [paths], true);
      return { files: [selected.file], question, model: 'source-fixture', digest: 'f'.repeat(64), proposeChange: true };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ...runners, sourceReview });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const key = 'editor-repair-fixture-key';
  const server = createStudioServer({ store, runner, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET',
    body: fields && new URLSearchParams(fields), headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  async function runTask() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
  }
  for (const [engine, source] of Object.entries(sourceNames)) {
    const workspace = join(root, engine);
    await mkdir(join(workspace, source.split('/')[0]), { recursive: true });
    if (engine === 'unity') {
      await mkdir(join(workspace, 'ProjectSettings'));
      await writeFile(join(workspace, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.3.8f1\n');
    } else {
      await writeFile(join(workspace, 'Relay.uproject'), '{"EngineAssociation":"5.9"}');
      await writeFile(join(workspace, 'Source', 'RelayEditor.Target.cs'), 'class RelayEditorTarget {}\n');
    }
    await writeFile(join(workspace, source), 'int pulses = 3;\n');
    await writeFile(join(workspace, `gamebrain-${engine}.json`), JSON.stringify({ testSuite: suite,
      ...(engine === 'unreal' && { project: 'Relay.uproject', editorVersion: '5.9.1' }) }));
    const project = store.createProject({ title: 'Relay', creator: 'Fixture', media: 'game', description: 'Editor repair.' });
    const route = `/studio/projects/${project}`;
    const details = path => store.missions.details(project, path.split('/').at(-1));
    const approve = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const scopeId = store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [`gamebrain-${engine}`, sourceSpecialist.id],
      actions: ['test', 'plan', 'improve'] });
    assert.match(await (await send(route + '/missions')).text(), /editor check/u);
    if (engine === 'unreal') {
      const descriptor = join(workspace, 'Relay.uproject');
      await writeFile(descriptor, '{"EngineAssociation":"5.9","AdditionalPluginDirectories":["../outside"]}');
      assert.equal((await send(route + '/missions/editor-check', { engine })).status, 409);
      await writeFile(descriptor, '{"EngineAssociation":"5.9","AdditionalPluginDirectories":["GamePlugins/Local"]}');
      await mkdir(join(workspace, 'GamePlugins', 'Local'), { recursive: true });
      await writeFile(join(workspace, 'GamePlugins', 'Local', 'fixture.txt'), 'Pinned dependency.');
    }
    const baseline = await post(route + '/missions/editor-check', { engine });
    await approve(baseline);
    await runTask();
    const [failed] = details(baseline).tasks;
    assert.equal(failed.editor_outcome, 'failed', failed.answer);
    assert.deepEqual(store.editorTests.list(project), []);
    assert.match(await (await send(baseline)).text(), /Expected 4 pulses/u);
    const repairRoute = `${baseline}/tasks/${failed.id}/editor-repair`;
    const fields = { scopeId, requestId: randomUUID(), file: source, attempts: '2', minutes: '15', question: 'Set pulses to four.' };
    assert.equal((await send(repairRoute, { ...fields, file: engine === 'unity' ? 'Assets/Tests/Relay.cs' : 'Source/RelayTests.cpp' })).status, 400);
    const repair = await post(repairRoute, fields);
    assert.equal(await post(repairRoute, fields), repair);
    assert.equal(await worker.tick(), false);
    if (engine === 'unreal') {
      const differentSuite = await post(repairRoute, { ...fields, requestId: randomUUID() });
      await approve(differentSuite);
      await runTask();
      alteredSuites.add(engine);
      await runTask();
      alteredSuites.delete(engine);
      assert.match(details(differentSuite).tasks.at(-1).answer, /different set of tests/u);
    } else {
      const stale = await post(repairRoute, { ...fields, requestId: randomUUID() });
      await approve(stale);
      await runTask();
      const path = join(workspace, source);
      await writeFile(path, 'int pulses = 3;\n// An intervening workspace edit.\n');
      await runTask();
      assert.match(details(stale).tasks.at(-1).answer, /no longer matches the repair baseline/u);
      await writeFile(path, 'int pulses = 3;\n');
    }
    await approve(repair);
    for (let index = 0; index < 4; index += 1) {
      assert.equal(await worker.tick(), true, JSON.stringify(details(repair).tasks.map(task => [task.run_state, task.answer, task.last_error])));
      await runner.stop();
      assert.equal(await worker.tick(), true);
    }
    const finished = details(repair);
    assert.equal(finished.editorRepair.status, 'Passed', JSON.stringify(finished.tasks.map(task => task.answer)));
    assert.deepEqual(finished.tasks.filter(task => task.editor_outcome).map(task => task.editor_outcome), ['failed', 'passed']);
    assert.match(await (await send(repair)).text(), /Use editor report in a revision/u);
    assert.equal((await send(`${repair}/tasks/${finished.tasks[0].id}/source-change`, {})).status, 409);
    const [passing] = store.editorTests.list(project);
    assert.equal(passing.evidence.outcome, 'passed');
    assert.equal(passing.evidence.stagedChange.file.path, source);
    assert.equal(await readFile(join(workspace, source), 'utf8'), 'int pulses = 3;\n');
    assert.match(await (await send(`${route}?editorTest=${passing.id}`)).text(), new RegExp(passing.id + '" selected', 'u'));
    await post(route + '/revisions', { label: 'Review staged check', destination: 'store', url: 'https://example.test/game',
      notes: 'Private test evidence.', editorTestId: passing.id });
    assert.match(await (await send(route)).text(), /Tested staged replacement/u);
  }
});
