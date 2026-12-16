import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { createDesktopStartupRunner, desktopStartupSpecialist } from '../src/desktop-startup.mjs';
import { createEditorTestRunner, evaluateUnityReport, evaluateUnrealReport } from '../src/editor-tests.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createPortableEngineRunner } from '../src/portable-engine.mjs';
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

test('Unity and Unreal repairs replay the pinned suite and package the passing source', async t => {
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
  const windows = process.platform === 'win32';
  const desktopHost = windows || process.platform === 'linux';
  const uat = join(engineRoot, 'Build', 'BatchFiles', windows ? 'RunUAT.bat' : 'RunUAT.sh');
  await mkdir(dirname(uat), { recursive: true });
  await writeFile(uat, 'Automation Tool stub', { mode: 0o755 });
  const buildCalls = [];
  const portableEngine = createPortableEngineRunner({ jobs: store.portableEngines, studioState: state, outputRoot: join(state, 'portable-packages'),
    unityEditor: unityPath, unrealEditor: unrealPath,
    async execute(file, args, options) {
      if (args[0] === '-version') return { stdout: '6000.3.8f1', stderr: '' };
      const engine = file === unityPath ? 'unity' : 'unreal';
      const project = options.cwd;
      const source = await readFile(join(project, sourceNames[engine]), 'utf8');
      assert.match(source, /^int pulses = 4;\n/u);
      buildCalls.push(engine);
      const binary = Buffer.alloc(72);
      if (windows) {
        binary.write('MZ');
        binary.writeUInt32LE(64, 0x3c);
        binary.write('PE\0\0', 64);
        binary.writeUInt16LE(0x8664, 68);
      } else {
        binary.writeUInt32BE(0x7f454c46);
        binary[4] = 2;
        binary[5] = 1;
        binary.writeUInt16LE(0x3e, 18);
      }
      if (engine === 'unity') {
        const launcher = args[args.indexOf(windows ? '-buildWindows64Player' : '-buildLinux64Player') + 1];
        const output = dirname(launcher);
        await writeFile(launcher, binary, { mode: 0o755 });
        await writeFile(join(output, windows ? 'UnityPlayer.dll' : 'UnityPlayer.so'), binary);
        await mkdir(join(output, 'Game_Data'));
        await writeFile(join(output, 'Game_Data', 'scene'), source);
      } else {
        assert.equal(await readFile(join(project, 'GamePlugins', 'Local', 'fixture.txt'), 'utf8'), 'Pinned dependency.');
        const command = options.windowsVerbatimArguments ? [...args.at(-1).matchAll(/"([^"]+)"/gu)].map(([, value]) => value) : args;
        assert.ok(command.includes('BuildCookRun'));
        const output = command.find(arg => arg.startsWith('-archivedirectory=')).slice(18);
        await mkdir(join(output, 'Relay', 'Content', 'Paks'), { recursive: true });
        await writeFile(join(output, 'Relay', 'Content', 'Paks', 'Relay.pak'), source);
        if (windows) {
          await mkdir(join(output, 'Relay', 'Binaries', 'Win64'), { recursive: true });
          await writeFile(join(output, 'Relay', 'Binaries', 'Win64', 'Relay-Win64-Shipping.exe'), binary);
          await writeFile(join(output, 'Relay.exe'), binary);
        } else {
          await mkdir(join(output, 'Relay', 'Binaries', 'Linux'), { recursive: true });
          await writeFile(join(output, 'Relay', 'Binaries', 'Linux', 'Relay-Linux-Shipping'), binary, { mode: 0o755 });
          await writeFile(join(output, 'Relay.sh'), '#!/bin/sh\nexec "./Relay/Binaries/Linux/Relay-Linux-Shipping" "$@"\n', { mode: 0o755 });
        }
      }
      return { stdout: '', stderr: '' };
    } });
  const stagedCompiles = new Set();
  const alteredSuites = new Set();
  const editorRuns = [];
  const simulatedStarts = [];
  const fixture = join(root, 'report.mjs');
  await writeFile(fixture, `
    import { readFile, writeFile } from 'node:fs/promises';
    import { join } from 'node:path';
    const [engine, source, folder, selectedSuite, changed] = process.argv.slice(2);
    const expected = selectedSuite === 'Studio.Replay' ? 'backup = 5' : 'pulses = 4';
    const passed = process.argv[7] === 'pass' || (await readFile(source, 'utf8')).includes(expected);
    const name = selectedSuite + '.' + (changed === 'yes' ? 'Other' : 'Smoke');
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
        const selectedSuite = engine === 'unity'
          ? args[args.indexOf('-testFilter') + 1].slice(1).split('($|', 1)[0].replaceAll('\\.', '.')
          : args.find(arg => arg.startsWith('-ExecCmds=Automation RunTest ')).slice('-ExecCmds=Automation RunTest '.length).split(';', 1)[0];
        editorRuns.push(engine);
        return run(process.execPath, [fixture, engine, join(options.cwd, sourceNames[engine]), folder, selectedSuite,
          alteredSuites.has(engine) ? 'yes' : 'no', simulatedStarts.shift() ?? 'normal'], options);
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
  const marker = 'Relay station ready';
  const startupCalls = [];
  const desktopStartup = createDesktopStartupRunner({ jobs: store.desktopStartupJobs, studioState: state,
    async execute(file, args, { cwd }) {
      if (args.includes('--gamebrain-startup-check')) {
        assert.deepEqual(args.slice(0, 3), ['-batchmode', '-nographics', '-logFile']);
        assert.equal(cwd, dirname(file));
        assert.match(await readFile(join(cwd, 'Game_Data', 'scene'), 'utf8'), /^int pulses = 4;\n/u);
        startupCalls.push('unity');
        await writeFile(args[3], `Engine initialization finished\n${marker}\n`);
      } else {
        assert.deepEqual(args.slice(0, 4), ['-nullrhi', '-nosound', '-unattended', '-stdout']);
        assert.equal(args.at(-1), '-GameBrainStartupCheck');
        assert.equal(file, windows ? join(cwd, 'Relay', 'Binaries', 'Win64', 'Relay-Win64-Shipping.exe')
          : join(cwd, 'Relay', 'Binaries', 'Linux', 'Relay-Linux-Shipping'));
        assert.match(await readFile(join(cwd, 'Relay', 'Content', 'Paks', 'Relay.pak'), 'utf8'), /^int pulses = 4;\n/u);
        startupCalls.push('unreal');
        await writeFile(args[4].slice('-abslog='.length), `[2026.12.05][  0]LogRelay: Display: ${marker}\n`);
      }
      return { code: 0, consoleText: '' };
    } });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: 'ollama', model: 'editor-check', async installedDigest() { return 'a'.repeat(64); },
    async complete(request) {
      return { complete: true, message: { role: 'assistant', content: JSON.stringify({ pick: request.format.properties.pick.enum[0] }) } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, ...runners, sourceReview, portableEngine, desktopStartup, localText });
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
  const send = (path, fields, authorized = true) => fetch(origin + path, { method: fields ? 'POST' : 'GET',
    body: fields && new URLSearchParams(fields), headers: { Origin: origin, Cookie: authorized ? cookie : '' }, redirect: 'manual' });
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
  let otherEditorFailure;
  for (const [engine, source] of Object.entries(sourceNames)) {
    const workspace = join(root, engine);
    await mkdir(join(workspace, source.split('/')[0]), { recursive: true });
    if (engine === 'unity') {
      await mkdir(join(workspace, 'ProjectSettings'));
      await mkdir(join(workspace, 'Packages'));
      await writeFile(join(workspace, 'Packages', 'manifest.json'), '{"dependencies":{}}');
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
    const scopeId = store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [`gamebrain-${engine}`, sourceSpecialist.id, specialistConsultant.id],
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
    const [measurement] = store.missions.researchOptions(project, details(baseline).id).records;
    assert.equal(measurement.roleId, engine + '-specialist');
    assert.equal(measurement.outcome, 'failed');
    assert.ok(measurement.failed > 0);
    assert.ok(!JSON.stringify(measurement).includes('Expected 4 pulses'));
    const consult = await post(baseline + '/evidence', { requestId: randomUUID(), scopeId, run: measurement.key,
      before: '', frame: '', problem: 'Does it fail consistently?', observation: 'Pulses seem to vary.' });
    await approve(consult);
    for (let i = 0; i < 3; i++) await runTask();
    const { offer } = store.missions.researchOptions(project, details(consult).id);
    const trial = await post(consult + '/trial', { requestId: randomUUID(), scopeId, key: offer.key, action: 'repeat' });
    await approve(trial);
    simulatedStarts.push('pass', 'normal', 'pass');
    for (let i = 0; i < 3; i++) await runTask();
    const replay = details(trial);
    assert.deepEqual(replay.tasks.map(task => task.editor_outcome), ['passed', 'failed', 'passed']);
    assert.throws(() => store.editorTests.buildSource(project, replay.id, replay.tasks[0].id), /passing editor check/u);
    const reviewHtml = await (await send(trial)).text();
    assert.doesNotMatch(reviewHtml, /Use editor report in a revision|Draft desktop build from tested source/u);
    assert.match(reviewHtml, /did not all match/u);
    assert.equal(store.editorTests.failures(project).length, 1);
    assert.deepEqual(store.editorTests.list(project), []);
    assert.match(await (await send(baseline)).text(), /Expected 4 pulses/u);
    assert.equal(store.projectDetails(project).revisions.length, 0);
    const editorIndex = route + '/workbench/editor-checks';
    const regression = `${editorIndex}/${failed.delivery_id}`;
    const retestRoute = regression + '/retest';
    const retestFields = { scopeId, requestId: randomUUID() };
    const otherProject = store.createProject({ title: 'Other project', creator: 'Fixture', media: 'game', description: 'No test evidence.' });
    const anonymous = await send(regression, undefined, false);
    assert.equal(anonymous.status, 303);
    assert.equal(anonymous.headers.get('location'), '/studio/sign-in');
    assert.equal((await send(retestRoute, retestFields, false)).status, 401);
    assert.equal((await send(regression.replace(project, otherProject))).status, 404);
    assert.equal((await send(retestRoute, { ...retestFields, scopeId: randomUUID() })).status, 409);
    assert.match(await (await send(route + '/workbench')).text(), /Editor regressions/u);
    assert.match(await (await send(baseline)).text(), /Open editor regression/u);
    let failedRetest;
    if (engine === 'unity' && process.env.GAMEBRAIN_TEST_CHROMIUM) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await page.context().addCookies([{ name, value, url: origin }]);
        await page.goto(origin + route + '/workbench');
        await page.getByRole('link', { name: 'Editor regressions' }).tap();
        await page.getByRole('link', { name: `Unity · ${suite}` }).tap();
        await page.getByText('Expected 4 pulses', { exact: true }).waitFor();
        retestFields.requestId = await page.locator('input[name=requestId]').inputValue();
        await page.getByRole('button', { name: 'Draft retest on current source' }).tap();
        await page.getByRole('heading', { name: 'Retest Unity editor failure' }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        failedRetest = new URL(page.url()).pathname;
      } finally { await browser.close(); }
    } else failedRetest = await post(retestRoute, retestFields);
    assert.equal(await post(retestRoute, retestFields), failedRetest);
    assert.equal(await worker.tick(), false);
    await approve(failedRetest);
    await runTask();
    const original = store.editorTests.failure(project, failed.delivery_id);
    assert.equal(details(failedRetest).tasks[0].editor_outcome, 'failed');
    assert.equal(store.editorTests.failures(project).length, 1);
    assert.match(await (await send(regression)).text(), /Still failing/u);
    const staleRetest = await post(retestRoute, { ...retestFields, requestId: randomUUID() });
    const sourcePath = join(workspace, source);
    const beforeRetest = editorRuns.length;
    await writeFile(sourcePath, 'int pulses = 4;\n');
    await approve(staleRetest);
    await runTask();
    assert.match(details(staleRetest).tasks[0].answer, /source changed after review/u);
    assert.equal(editorRuns.length, beforeRetest);
    await writeFile(sourcePath, 'int pulses = 3;\n');

    const originalFile = join(original.output_directory, original.evidence.reportFile);
    const originalBytes = await readFile(originalFile);
    const changedEvidence = await post(retestRoute, { ...retestFields, requestId: randomUUID() });
    try {
      await writeFile(originalFile, 'Changed original test report.');
      assert.equal((await send(retestRoute, { ...retestFields, requestId: randomUUID() })).status, 409);
      await approve(changedEvidence);
      await runTask();
      assert.match(details(changedEvidence).tasks[0].answer, /saved editor test report changed/u);
      assert.equal(editorRuns.length, beforeRetest);
    } finally { await writeFile(originalFile, originalBytes); }
    const settingsPath = join(workspace, `gamebrain-${engine}.json`);
    const settings = await readFile(settingsPath, 'utf8');
    try {
      await writeFile(settingsPath, JSON.stringify({ ...JSON.parse(settings), testSuite: 'Other.Suite' }));
      assert.equal((await send(retestRoute, { ...retestFields, requestId: randomUUID() })).status, 409);
    } finally { await writeFile(settingsPath, settings); }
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
    if (!desktopHost) continue;
    const packageRoute = `${repair}/tasks/${finished.tasks.at(-1).id}/editor-build`;
    assert.equal((await send(packageRoute, {}, false)).status, 401);
    assert.equal((await send(packageRoute, {})).status, 409);
    store.missions.saveScope(project, { workspace, mode: 'mission',
      agentIds: [`gamebrain-${engine}`, `gamebrain-${engine}-build`, sourceSpecialist.id, desktopStartupSpecialist.id], actions: ['test', 'plan', 'build'] });
    assert.match(await (await send(repair)).text(), /Draft desktop build from tested source/u);
    assert.equal((await send(`${baseline}/tasks/${failed.id}/editor-build`, {})).status, 404);
    const report = join(passing.output_directory, passing.evidence.reportFile);
    const reportBytes = await readFile(report);
    const staleBuild = await post(packageRoute, {});
    const changedFile = engine === 'unreal' ? join(workspace, 'GamePlugins', 'Local', 'fixture.txt') : report;
    const bytes = await readFile(changedFile);
    await writeFile(changedFile, 'Changed after draft');
    await approve(staleBuild);
    await runTask();
    assert.match(details(staleBuild).tasks[0].answer, engine === 'unreal' ? /no longer matches the tested editor source/u : /report changed/u);
    await writeFile(changedFile, bytes);
    assert.ok(!buildCalls.includes(engine));
    let build;
    if (engine === 'unreal' && process.env.GAMEBRAIN_TEST_CHROMIUM) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await page.context().addCookies([{ name, value, url: origin }]);
        await page.goto(origin + repair);
        await page.getByRole('button', { name: 'Draft desktop build from tested source' }).click();
        await page.waitForURL(url => url.pathname.startsWith(route + '/missions/') && url.pathname !== repair);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        build = new URL(page.url()).pathname;
      } finally {
        await browser.close();
      }
    } else {
      build = await post(packageRoute, {});
    }
    assert.match(await (await send(build)).text(), /Tested source SHA-256/u);
    assert.equal(await worker.tick(), false);
    await approve(build);
    await runTask();
    const [built] = details(build).tasks;
    assert.equal(built.run_state, 'completed', built.answer);
    const [result] = store.portableEngines.list(project);
    assert.equal(result.id, built.delivery_id);
    assert.equal(result.evidence.inputs.sha256, passing.evidence.candidateSha256);
    assert.equal(result.evidence.testedEditor.id, passing.id);
    assert.equal(result.evidence.testedEditor.reportSha256, passing.evidence.sha256);
    assert.deepEqual(buildCalls.filter(call => call === engine), [engine]);
    const payload = engine === 'unity' ? 'Game_Data/scene' : 'Relay/Content/Paks/Relay.pak';
    assert.equal(await readFile(join(result.output_directory, payload), 'utf8'), 'int pulses = 4;\n');
    assert.equal(await readFile(join(workspace, source), 'utf8'), 'int pulses = 3;\n');
    assert.match(await (await send(build)).text(), /Use tested build in a revision/u);
    const revisionPage = await (await send(`${route}?portableResult=${result.id}`)).text();
    for (const id of [result.id, passing.id]) assert.match(revisionPage, new RegExp(id + '" selected', 'u'));
    const revisionFields = { label: 'Desktop from tested source', destination: 'download', hostedPackage: 'yes',
      notes: 'Review the package and its original editor report.', portableResultId: result.id };
    assert.equal((await send(route + '/revisions', { ...revisionFields, editorTestId: randomUUID() })).status, 409);
    await writeFile(report, 'Tampered after packaging');
    assert.equal((await send(route + '/revisions', revisionFields)).status, 409);
    await writeFile(report, reportBytes);
    await post(route + '/revisions', revisionFields);
    const [revision] = store.projectDetails(project).revisions;
    assert.equal(revision.editorTest.sha256, passing.evidence.sha256);
    assert.equal(revision.buildEvidence.inputs.sha256, revision.editorTest.candidateSha256);
    assert.match(await (await send(route)).text(), /source verified by the attached editor report/u);
    const revisionRoute = `${route}/revisions/${revision.id}`;
    const startup = await post(revisionRoute + '/desktop-startup', { expectedLog: marker });
    assert.equal(await worker.tick(), false);
    await approve(startup);
    await runTask();
    const [check] = store.projectDetails(project).revisions[0].desktopStartupChecks;
    assert.equal(check.outcome, 'passed');
    assert.equal(check.profile, engine);
    assert.equal(check.buildId, result.id);
    assert.equal((await send(revisionRoute + '/package', undefined, false)).status, 401);
    assert.equal((await send(revisionRoute + '/publish', {})).status, 409);
    await post(revisionRoute + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Verified the reviewed package.' });
    await post(revisionRoute + '/publish', {});
    const release = store.catalog().find(item => item.project_id === project);
    const download = await send(`/releases/${release.id}/download`, undefined, false);
    assert.equal(download.status, 200);
    assert.equal(Buffer.from(await download.arrayBuffer()).readUInt32LE(), 0x04034b50);
    await writeFile(sourcePath, 'int pulses = 4;\n');
    const activeScopeId = store.missions.scope(project).id;
    if (engine === 'unreal') {
      const substituted = await post(retestRoute, { scopeId: activeScopeId, requestId: randomUUID() });
      await approve(substituted);
      alteredSuites.add(engine);
      try { await runTask(); } finally { alteredSuites.delete(engine); }
      assert.match(details(substituted).tasks[0].answer, /different set of tests/u);
      assert.equal(details(substituted).tasks[0].editor_check, null);
    }
    const fixedRetest = await post(retestRoute, { scopeId: activeScopeId, requestId: randomUUID() });
    await approve(fixedRetest);
    await runTask();
    const [fixed] = details(fixedRetest).tasks;
    const checked = JSON.parse(fixed.editor_check);
    assert.equal(checked.outcome, 'passed');
    assert.equal(checked.testsSha256, original.evidence.testsSha256);
    assert.notEqual(checked.sourceSha256, original.evidence.sourceSha256);
    assert.equal(checked.candidateSha256, JSON.parse(fixed.input).editorCheck.sourceSha256);
    assert.ok(store.editorTests.retests(project, failed.delivery_id).some(retest => retest.mission_id === fixed.mission_id && retest.outcome === 'passed'));
    assert.match(await (await send(regression)).text(), /Passed/u);
    assert.match(await (await send(fixedRetest)).text(), /Draft desktop build from tested source/u);
    const retestedBuild = await post(`${fixedRetest}/tasks/${fixed.id}/editor-build`, {});
    await approve(retestedBuild);
    await runTask();
    const [retained] = details(retestedBuild).tasks;
    assert.equal(retained.run_state, 'completed', retained.answer);
    const packaged = store.portableEngines.list(project).find(item => item.id === retained.delivery_id);
    assert.equal(packaged.evidence.testedEditor.id, fixed.delivery_id);
    assert.equal(packaged.evidence.testedEditor.reportSha256, checked.sha256);
    assert.equal(packaged.evidence.inputs.sha256, checked.candidateSha256);
    assert.equal(await readFile(join(packaged.output_directory, payload), 'utf8'), 'int pulses = 4;\n');
    assert.equal(await readFile(sourcePath, 'utf8'), 'int pulses = 4;\n');

    const alternateSettings = { ...JSON.parse(settings), testSuite: 'Studio.Replay',
      ...(engine === 'unity' && { testPlatform: 'PlayMode' }) };
    await writeFile(settingsPath, JSON.stringify(alternateSettings));
    let alternate;
    if (engine === 'unreal') {
      const legacy = await runner.draftEditorCheck(engine, workspace);
      delete legacy.settingsIdentity;
      alternate = `${route}/missions/${store.missions.draftEditorCheck(project, activeScopeId, legacy)}`;
    } else alternate = await post(route + '/missions/editor-check', { engine });
    await approve(alternate);
    await runTask();
    const [alternateFailed] = details(alternate).tasks;
    assert.equal(alternateFailed.editor_outcome, 'failed');
    const batchRoute = editorIndex + '/batch-retest';
    const first = 'report-' + alternateFailed.delivery_id;
    const second = 'report-' + failed.delivery_id;
    const batchFields = { scopeId: activeScopeId, requestId: randomUUID(), [first]: 'yes', [second]: 'yes' };
    assert.equal((await send(batchRoute, { scopeId: activeScopeId, requestId: randomUUID(), [first]: 'yes' })).status, 400);
    if (otherEditorFailure) {
      assert.equal((await send(batchRoute, { ...batchFields, ['report-' + otherEditorFailure]: 'yes' })).status, 404);
    }
    otherEditorFailure = failed.delivery_id;
    await writeFile(settingsPath, JSON.stringify({ ...alternateSettings, editorTarget: 'ChangedEditorTarget' }));
    assert.equal((await send(batchRoute, batchFields)).status, 409);
    await writeFile(settingsPath, JSON.stringify(alternateSettings));
    let mixedBatch;
    if (engine === 'unity' && process.env.GAMEBRAIN_TEST_CHROMIUM) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await page.context().addCookies([{ name, value, url: origin }]);
        await page.goto(origin + editorIndex);
        await page.getByRole('checkbox', { name: 'Retest Studio.Replay' }).check();
        await page.getByRole('checkbox', { name: 'Retest Studio.Gameplay' }).check();
        batchFields.requestId = await page.locator('input[name=requestId]').inputValue();
        await page.getByRole('button', { name: 'Draft selected Unity retests' }).tap();
        await page.getByRole('heading', { name: 'Retest Unity editor regressions' }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        mixedBatch = new URL(page.url()).pathname;
      } finally { await browser.close(); }
    } else mixedBatch = await post(batchRoute, batchFields);
    assert.equal(await post(batchRoute, batchFields), mixedBatch);
    assert.equal(await worker.tick(), false);
    await approve(mixedBatch);
    await runTask();
    await runTask();
    const mixed = details(mixedBatch);
    const checks = mixed.tasks.map(task => JSON.parse(task.editor_check));
    assert.deepEqual(checks.map(item => [item.suite, item.outcome]), [['Studio.Replay', 'failed'], [suite, 'passed']]);
    assert.deepEqual(mixed.editorRetestOutcomes, { passed: 1, failed: 1, unavailable: 0, total: 2 });
    assert.equal(checks[0].sourceSha256, checks[1].sourceSha256);
    if (engine === 'unity') assert.deepEqual(checks.map(item => item.mode), ['PlayMode', 'EditMode']);
    assert.equal((await send(`${mixedBatch}/tasks/${mixed.tasks[1].id}/editor-build`, {})).status, 404);
    assert.match(await (await send(regression)).text(), /Passed/u);
    assert.match(await (await send(`${editorIndex}/${alternateFailed.delivery_id}`)).text(), /Still failing/u);

    const repaired = 'int pulses = 4;\nint backup = 5;\n';
    await writeFile(sourcePath, repaired);
    const unavailable = await post(batchRoute, { ...batchFields, requestId: randomUUID() });
    await approve(unavailable);
    alteredSuites.add(engine);
    try { await runTask(); } finally { alteredSuites.delete(engine); }
    await runTask();
    const partial = details(unavailable);
    assert.match(partial.tasks[0].answer, /different set of tests/u);
    assert.deepEqual(partial.editorRetestOutcomes, { passed: 1, failed: 0, unavailable: 1, total: 2 });
    assert.equal((await send(`${unavailable}/tasks/${partial.tasks[1].id}/editor-build`, {})).status, 404);

    const passingBatch = await post(batchRoute, { ...batchFields, requestId: randomUUID() });
    await approve(passingBatch);
    await runTask();
    await runTask();
    const completed = details(passingBatch);
    assert.deepEqual(completed.editorRetestOutcomes, { passed: 2, failed: 0, unavailable: 0, total: 2 });
    const sibling = store.editorTests.get(project, completed.tasks[1].delivery_id);
    const siblingReport = join(sibling.output_directory, sibling.evidence.reportFile);
    const siblingBytes = await readFile(siblingReport);
    const buildPath = `${passingBatch}/tasks/${completed.tasks[0].id}/editor-build`;
    try {
      await writeFile(siblingReport, 'Tampered sibling report.');
      assert.equal((await send(buildPath, {})).status, 409);
    } finally { await writeFile(siblingReport, siblingBytes); }
    const finalBuild = await post(buildPath, {});
    await approve(finalBuild);
    await runTask();
    const finalPackage = store.portableEngines.list(project).find(item => item.id === details(finalBuild).tasks[0].delivery_id);
    assert.equal(finalPackage.evidence.testedEditor.missionId, completed.id);
    assert.equal(finalPackage.evidence.inputs.sha256, JSON.parse(completed.tasks[0].editor_check).sourceSha256);
    assert.deepEqual(finalPackage.evidence.testedEditorBatch.map(item => item.id), completed.tasks.map(task => task.delivery_id));
    assert.equal(await readFile(join(finalPackage.output_directory, payload), 'utf8'), repaired);
    const batchRevision = { label: 'Desktop checked by two suites', destination: 'download', hostedPackage: 'yes',
      notes: 'Review both passing editor reports.', portableResultId: finalPackage.id };
    try {
      await writeFile(siblingReport, 'Changed after the build.');
      assert.equal((await send(route + '/revisions', batchRevision)).status, 409);
    } finally { await writeFile(siblingReport, siblingBytes); }
    await post(route + '/revisions', batchRevision);
    assert.match(await (await send(route)).text(), /source verified by 2 editor reports/u);

    const originalScope = store.missions.scope(project);
    const scopeSettings = { workspace, mode: engine === 'unity' ? 'mission' : 'yolo',
      agentIds: originalScope.agents, actions: originalScope.actions };
    const noBuildScope = store.missions.saveScope(project, { ...scopeSettings, actions: ['test'] });
    const packageFields = { ...batchFields, scopeId: noBuildScope, requestId: randomUUID(), packDesktop: 'yes' };
    assert.equal((await send(batchRoute, packageFields)).status, 409);
    assert.doesNotMatch(await (await send(editorIndex)).text(), /Package a desktop build if every retest passes/u);
    packageFields.scopeId = store.missions.saveScope(project, scopeSettings);
    const approveBatch = path => post(path + '/authorize', { mode: scopeSettings.mode, reviewed: details(path).reviewKey });
    const newPackageDraft = () => post(batchRoute, { ...packageFields, requestId: randomUUID() });
    const buildsBefore = buildCalls.length;

    await writeFile(sourcePath, 'int pulses = 4;\n');
    const failedPackage = await newPackageDraft();
    assert.equal(details(failedPackage).state, 'draft');
    assert.equal(await worker.tick(), false);
    await approveBatch(failedPackage);
    await runTask();
    await runTask();
    assert.equal(await worker.tick(), true);
    const stopped = details(failedPackage);
    assert.deepEqual(stopped.editorRetestOutcomes, { passed: 1, failed: 1, unavailable: 0, total: 2 });
    assert.equal(stopped.editorBatchBuild.run_state, 'failed');
    assert.match(stopped.editorBatchBuild.last_error, /requires a verified pass from every editor retest/u);
    assert.equal(stopped.editorBatchBuild.delivery_id, null);
    assert.equal(buildCalls.length, buildsBefore);

    await writeFile(sourcePath, repaired);
    if (engine === 'unity') {
      const unverifiable = await newPackageDraft();
      await approveBatch(unverifiable);
      alteredSuites.add(engine);
      try { await runTask(); } finally { alteredSuites.delete(engine); }
      await runTask();
      assert.equal(await worker.tick(), true);
      const unavailablePackage = details(unverifiable);
      assert.deepEqual(unavailablePackage.editorRetestOutcomes, { passed: 1, failed: 0, unavailable: 1, total: 2 });
      assert.match(unavailablePackage.editorBatchBuild.last_error, /requires a verified pass/u);
      assert.equal(unavailablePackage.editorBatchBuild.delivery_id, null);
      assert.equal(buildCalls.length, buildsBefore);

      const changedEvidence = await newPackageDraft();
      await approveBatch(changedEvidence);
      await runTask();
      await runTask();
      const beforeBuild = details(changedEvidence);
      const secondary = store.editorTests.get(project, beforeBuild.tasks[1].delivery_id);
      const file = join(secondary.output_directory, secondary.evidence.reportFile);
      const bytes = await readFile(file);
      try {
        await writeFile(file, 'This report changed after the retest.');
        await runTask();
        const rejected = details(changedEvidence).editorBatchBuild;
        assert.equal(rejected.run_state, 'failed');
        assert.match(rejected.answer, /saved editor test report changed/u);
        assert.equal(buildCalls.length, buildsBefore);
      } finally { await writeFile(file, bytes); }
    }

    let automaticBuild;
    if (engine === 'unity' && process.env.GAMEBRAIN_TEST_CHROMIUM) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await page.context().addCookies([{ name, value, url: origin }]);
        await page.goto(origin + editorIndex);
        await page.getByRole('checkbox', { name: 'Retest Studio.Replay' }).check();
        await page.getByRole('checkbox', { name: 'Retest Studio.Gameplay' }).check();
        await page.getByRole('checkbox', { name: 'Package a desktop build if every retest passes' }).check();
        packageFields.requestId = await page.locator('input[name=requestId]').inputValue();
        await page.getByRole('button', { name: 'Draft selected Unity retests' }).tap();
        await page.getByRole('heading', { name: 'Retest and package Unity desktop' }).waitFor();
        await page.getByText('Review pipeline commands and inputs', { exact: true }).tap();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        automaticBuild = new URL(page.url()).pathname;
      } finally { await browser.close(); }
    } else automaticBuild = await post(batchRoute, packageFields);
    assert.equal(await post(batchRoute, packageFields), automaticBuild);
    const onlyRetest = { ...packageFields };
    delete onlyRetest.packDesktop;
    assert.equal((await send(batchRoute, onlyRetest)).status, 409);
    const frozen = details(automaticBuild);
    assert.deepEqual(frozen.tasks.map(task => task.action), ['test', 'test', 'build']);
    const plannedBuild = JSON.parse(frozen.editorBatchBuild.input);
    assert.equal(plannedBuild.editorBatchBuild.sourceSha256, JSON.parse(frozen.tasks[0].input).editorCheck.sourceSha256);
    assert.ok(plannedBuild.portable.commands.build.length);
    assert.equal(await worker.tick(), false);
    const revisionsBefore = store.projectDetails(project).revisions.length;
    await approveBatch(automaticBuild);
    await runTask();
    assert.equal(buildCalls.length, buildsBefore);
    await runTask();
    assert.equal(buildCalls.length, buildsBefore);
    if (engine === 'unity') {
      await post(automaticBuild + '/pause', {});
      assert.equal(await worker.tick(), false);
      await post(automaticBuild + '/resume', {});
    }
    await runTask();
    const automated = details(automaticBuild);
    assert.deepEqual(automated.editorRetestOutcomes, { passed: 2, failed: 0, unavailable: 0, total: 2 });
    assert.equal(automated.editorBatchBuild.run_state, 'completed', automated.editorBatchBuild.answer);
    assert.equal(automated.complete, true);
    const automatedPackage = store.portableEngines.get(project, automated.editorBatchBuild.delivery_id);
    assert.equal(automatedPackage.evidence.testedEditor.missionId, automated.id);
    assert.deepEqual(automatedPackage.evidence.testedEditorBatch.map(item => item.id), automated.tasks.slice(0, 2).map(task => task.delivery_id));
    assert.equal(automatedPackage.evidence.inputs.sha256, plannedBuild.editorBatchBuild.sourceSha256);
    assert.equal(await readFile(join(automatedPackage.output_directory, payload), 'utf8'), repaired);
    assert.equal(store.projectDetails(project).revisions.length, revisionsBefore);
    assert.match(await (await send(automaticBuild)).text(), /Use tested build in a revision/u);

    const startupFields = { ...packageFields, requestId: randomUUID(), startupLog: marker };
    assert.equal((await send(batchRoute, { ...startupFields, startupLog: marker + '\nAnother line' })).status, 400);
    const withoutPackage = { ...startupFields };
    delete withoutPackage.packDesktop;
    assert.equal((await send(batchRoute, withoutPackage)).status, 409);
    const noStartupScope = store.missions.saveScope(project, { ...scopeSettings,
      agentIds: scopeSettings.agentIds.filter(agent => agent !== desktopStartupSpecialist.id) });
    assert.equal((await send(batchRoute, { ...startupFields, scopeId: noStartupScope })).status, 409);
    packageFields.scopeId = store.missions.saveScope(project, scopeSettings);
    startupFields.scopeId = packageFields.scopeId;
    const newStartupDraft = fields => post(batchRoute, { ...startupFields, requestId: randomUUID(), ...fields });

    if (engine === 'unity') {
      await writeFile(sourcePath, 'int pulses = 4;\n');
      const noPackage = await newStartupDraft();
      await approveBatch(noPackage);
      const calls = startupCalls.length;
      await runTask();
      await runTask();
      assert.equal(await worker.tick(), true);
      assert.equal(await worker.tick(), true);
      const blocked = details(noPackage);
      assert.match(blocked.editorBatchBuild.last_error, /verified pass from every editor retest/u);
      assert.match(blocked.tasks.at(-1).last_error, /requires a verified package/u);
      assert.equal(blocked.tasks.at(-1).delivery_id, null);
      assert.equal(startupCalls.length, calls);
      await writeFile(sourcePath, repaired);

      const tampered = await newStartupDraft();
      await approveBatch(tampered);
      await runTask();
      await runTask();
      await runTask();
      const ready = details(tampered);
      const secondReport = store.editorTests.get(project, ready.tasks[1].delivery_id);
      const file = join(secondReport.output_directory, secondReport.evidence.reportFile);
      const bytes = await readFile(file);
      try {
        await writeFile(file, 'The secondary editor report changed after passing.');
        await runTask();
        assert.match(details(tampered).tasks.at(-1).answer, /saved editor test report changed/u);
        assert.equal(startupCalls.length, calls);
        assert.equal(store.projectDetails(project).revisions.length, revisionsBefore);
      } finally { await writeFile(file, bytes); }
    }

    let checkedDesktop;
    if (engine === 'unity' && process.env.GAMEBRAIN_TEST_CHROMIUM) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await page.context().addCookies([{ name, value, url: origin }]);
        await page.goto(origin + editorIndex);
        await page.getByRole('checkbox', { name: 'Retest Studio.Replay' }).check();
        await page.getByRole('checkbox', { name: 'Retest Studio.Gameplay' }).check();
        await page.getByRole('checkbox', { name: 'Package a desktop build if every retest passes' }).check();
        await page.getByLabel('Expected desktop startup log line', { exact: false }).fill(marker);
        startupFields.requestId = await page.locator('input[name=requestId]').inputValue();
        await page.getByRole('button', { name: 'Draft selected Unity retests' }).tap();
        await page.getByRole('heading', { name: 'Desktop startup check' }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        checkedDesktop = new URL(page.url()).pathname;
      } finally { await browser.close(); }
    } else checkedDesktop = await post(batchRoute, startupFields);
    assert.equal(await post(batchRoute, startupFields), checkedDesktop);
    assert.equal((await send(batchRoute, { ...startupFields, startupLog: 'Another line' })).status, 409);
    const planned = details(checkedDesktop);
    assert.deepEqual(planned.tasks.map(task => task.action), ['test', 'test', 'build', 'test']);
    const plannedStartup = JSON.parse(planned.tasks.at(-1).input).desktopStartup;
    assert.equal(plannedStartup.marker, marker);
    assert.equal(await worker.tick(), false);
    await approveBatch(checkedDesktop);
    const beforeStartup = startupCalls.length;
    await runTask();
    await runTask();
    await runTask();
    assert.equal(startupCalls.length, beforeStartup);
    assert.equal(store.projectDetails(project).revisions.length, revisionsBefore);
    await runTask();
    assert.equal(startupCalls.length, beforeStartup + 1);
    const checkedMission = details(checkedDesktop);
    const checkedRevision = store.projectDetails(project).revisions.find(item => item.id === plannedStartup.revisionId);
    const [startupResult] = checkedRevision.desktopStartupChecks;
    assert.equal(checkedMission.complete, true);
    assert.equal(startupResult.outcome, 'passed');
    assert.equal(startupResult.buildId, checkedMission.editorBatchBuild.delivery_id);
    assert.deepEqual(startupResult.editorReportSha256s, checkedRevision.buildEvidence.testedEditorBatch.map(item => item.reportSha256));
    assert.equal(checkedRevision.editorTest.sha256, checkedRevision.buildEvidence.testedEditor.reportSha256);
    assert.equal(checkedRevision.published, 0);
    assert.equal((await send(`${route}/revisions/${checkedRevision.id}/publish`, {})).status, 409);
    const privatePackage = await send(`${route}/revisions/${checkedRevision.id}/package`);
    assert.equal(privatePackage.status, 200);
    assert.equal(Buffer.from(await privatePackage.arrayBuffer()).readUInt32LE(), 0x04034b50);

    if (engine === 'unreal') {
      const failsStartup = await newStartupDraft({ startupLog: 'Missing startup line' });
      await approveBatch(failsStartup);
      for (let step = 0; step < 4; step++) await runTask();
      const result = details(failsStartup).tasks.at(-1);
      assert.ok(result.desktop_finding_id);
      const failure = await (await send(`${route}/workbench/${result.desktop_finding_id}`)).text();
      assert.match(failure, /Missing startup line/u);
      assert.match(await (await send(failsStartup)).text(), /Open Workbench finding/u);
      const failedRevision = store.projectDetails(project).revisions.find(item => item.id === JSON.parse(result.desktop_startup).revisionId);
      assert.equal(failedRevision.desktopStartupChecks[0].outcome, 'failed');
      assert.equal(failedRevision.published, 0);

      const revoked = await newPackageDraft();
      await approveBatch(revoked);
      await runTask();
      await runTask();
      const packagingCount = buildCalls.length;
      store.missions.saveScope(project, { ...scopeSettings, actions: ['test'] });
      assert.equal(await worker.tick(), false);
      assert.equal(details(revoked).editorBatchBuild.run_state, null);
      assert.equal(buildCalls.length, packagingCount);
    }
  }
});
