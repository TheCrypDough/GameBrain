import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { createEditorTestRunner, evaluateUnityReport, evaluateUnrealReport } from '../src/editor-tests.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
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
