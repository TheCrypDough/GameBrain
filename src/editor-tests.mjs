import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { regularFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { readUnityProjectVersion, unityVersion, unityVersionFile } from './unity-desktop.mjs';

const runFile = promisify(execFile);
const unrealVersion = /^\d+\.\d+\.\d+$/u;
const maxReportBytes = 4 * 1024 * 1024;

export const editorSpecialists = {
  unity: { id: 'gamebrain-unity', name: 'Local Unity test worker', actions: ['test'] },
  unreal: { id: 'gamebrain-unreal', name: 'Local Unreal test worker', actions: ['test'] }
};

async function boundedRead(path, label, limit = maxReportBytes) {
  const opened = await regularFile(path).catch(() => { throw new Error(`Missing or unreadable ${label}.`); });
  try {
    if (opened.info.size > limit) throw new Error(`${label} exceeds its size limit.`);
    const buffer = Buffer.alloc(opened.info.size + 1);
    const { bytesRead } = await opened.handle.read(buffer);
    if (bytesRead !== opened.info.size) throw new Error(`${label} changed while reading.`);
    return buffer.subarray(0, bytesRead);
  } finally {
    await opened.handle.close();
  }
}

async function readJson(path, label, limit) {
  return JSON.parse((await boundedRead(path, label, limit)).toString('utf8').replace(/^\uFEFF/u, ''));
}

function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('The test report has missing or invalid counts.');
  return value;
}

function attrs(tag) {
  const values = new Map();
  for (const [, key, , value] of tag.matchAll(/([\w-]+)\s*=\s*(["'])([\s\S]*?)\2/gu)) {
    if (values.has(key)) throw new Error('The Unity report contains duplicate attributes.');
    values.set(key, value);
  }
  return values;
}

function xmlCount(stats, name) {
  const value = stats.get(name);
  return count(/^\d+$/u.test(value) ? Number(value) : NaN);
}

function suiteMatches(name, suite) {
  return typeof name === 'string' && (name === suite || name.startsWith(`${suite}.`) || name.startsWith(`${suite}(`));
}

export function evaluateUnityReport(text, suite) {
  const xml = text.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/gu, '');
  const root = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?<test-run(\s[^>]+)>/u.exec(xml);
  if (!root || !/<\/test-run>\s*$/u.test(xml) || /<!DOCTYPE|<!ENTITY/u.test(xml)) throw new Error('Unity did not produce a complete NUnit test report.');
  const stats = attrs(root[1]);
  const total = xmlCount(stats, 'total');
  const passed = xmlCount(stats, 'passed');
  const failed = xmlCount(stats, 'failed');
  const cases = [...xml.matchAll(/<test-case(\s[^>]+)>/gu)].map(match => attrs(match[1]));
  if (!total || total !== passed || failed || stats.get('result') !== 'Passed' || cases.length !== total
    || !cases.every(item => item.get('result') === 'Passed' && suiteMatches(item.get('fullname'), suite))) {
    throw new Error('Unity did not report a non-empty passing run for the configured test suite.');
  }
  return { passed, warnings: 0 };
}

export function evaluateUnrealReport(text, suite) {
  const report = JSON.parse(text.replace(/^\uFEFF/u, ''));
  const passed = count(report.succeeded) + count(report.succeededWithWarnings);
  const warnings = report.succeededWithWarnings;
  if (count(report.failed) || count(report.notRun) || count(report.inProcess) || !passed || !Array.isArray(report.tests)
    || report.tests.length !== passed || !report.tests.every(item => suiteMatches(item.fullTestPath, suite)
      && item.state === 'Success' && item.errors === 0 && Number.isSafeInteger(item.warnings) && item.warnings >= 0)
    || report.tests.filter(item => item.warnings > 0).length !== warnings) {
    throw new Error('Unreal did not report a non-empty passing run for the configured automation suite.');
  }
  return { passed, warnings };
}

async function unityPlan(workspace, executable, folder, settings, execute) {
  const expected = await readUnityProjectVersion(workspace);
  const detected = await execute(executable, ['-version'], { windowsHide: true, timeout: 30_000, maxBuffer: 256 * 1024 });
  if (unityVersion.exec(`${detected.stdout}\n${detected.stderr}`)?.[0] !== expected) {
    throw new Error(`Select the Unity ${expected} editor recorded by the project.`);
  }
  const mode = settings.testPlatform ?? 'EditMode';
  if (!['EditMode', 'PlayMode'].includes(mode)) throw new Error('Choose EditMode or PlayMode for the Unity test platform.');
  const suite = required(settings.testSuite, 'Unity test suite', 160);
  if (!/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*$/u.test(suite)) throw new Error('Use a full Unity test name or namespace as the suite.');
  const reportFile = 'results.xml';
  const filter = `^${suite.replaceAll('.', '\\.')}($|\\.|\\()`;
  return { descriptor: unityVersionFile, mode, suite, version: expected, reportFile, verify: evaluateUnityReport,
    args: ['-batchmode', '-nographics', '-projectPath', workspace, '-runTests', '-testPlatform', mode,
      '-testFilter', filter, '-testResults', join(folder, reportFile), '-logFile', join(folder, 'editor.log')] };
}

export async function readUnrealProject(workspace, executable, settings) {
  settings ??= await readJson(join(workspace, 'gamebrain-unreal.json'), 'gamebrain-unreal.json', 4096);
  const descriptor = required(settings.project, 'Unreal project descriptor', 180);
  if (!/^[A-Za-z0-9_-][A-Za-z0-9_. -]*\.uproject$/u.test(descriptor)) throw new Error('Name a .uproject file at the root of the approved workspace.');
  const project = await readJson(join(workspace, descriptor), descriptor, 64 * 1024);
  const association = typeof project.EngineAssociation === 'string' ? project.EngineAssociation : '';
  const expected = required(settings.editorVersion, 'Unreal editor version', 40);
  if (!unrealVersion.test(expected) || (/^\d+\.\d+(?:\.\d+)?$/u.test(association)
    && expected !== association && !expected.startsWith(`${association}.`))) {
    throw new Error('Set the Unreal editor version to match the selected project association.');
  }
  const versionFile = join(dirname(executable), '..', '..', 'Build', 'Build.version');
  const versionBytes = await boundedRead(versionFile, 'Unreal Engine Build.version', 4096);
  const build = JSON.parse(versionBytes.toString('utf8').replace(/^\uFEFF/u, ''));
  const version = [build.MajorVersion, build.MinorVersion, build.PatchVersion].join('.');
  if (version !== expected) throw new Error(`Select the Unreal Engine ${expected} editor recorded by the project.`);
  return { descriptor, version, versionFile, versionSha256: createHash('sha256').update(versionBytes).digest('hex') };
}

async function unrealPlan(workspace, executable, folder, settings) {
  const { descriptor, version } = await readUnrealProject(workspace, executable, settings);
  const suite = required(settings.testSuite, 'Unreal automation suite', 160);
  if (!/^[A-Za-z0-9_][A-Za-z0-9_ .-]*$/u.test(suite)) throw new Error('Use a single named Unreal automation suite or test.');
  return { descriptor, mode: 'Editor automation', suite, version, reportFile: 'index.json', verify: evaluateUnrealReport,
    args: [join(workspace, descriptor), '-unattended', '-nop4', '-NullRHI', '-nosound', '-NoSplash',
      `-ExecCmds=Automation RunTest ${suite};Quit`, `-ReportExportPath=${folder}`, `-abslog=${join(folder, 'editor.log')}`] };
}

export function createEditorTestRunner({ engine, executable, jobs, outputRoot, execute = runFile, clock = Date.now }) {
  const engineInfo = editorSpecialists[engine];
  if (!engineInfo || typeof executable !== 'string' || !isAbsolute(executable)) {
    throw new Error('Set the editor executable to an absolute file path.');
  }
  async function installedEditor() {
    const path = await realpath(executable);
    const { handle } = await regularFile(path);
    await handle.close();
    return path;
  }
  async function perform(job) {
    if (job.action !== 'test' || await realpath(job.workspace) !== job.workspace) throw new Error('Confirm the approved editor test workspace.');
    const editor = await installedEditor();
    const settings = await readJson(join(job.workspace, `gamebrain-${engine}.json`), `gamebrain-${engine}.json`, 4096);
    const folder = join(outputRoot, job.id);
    const plan = await (engine === 'unity' ? unityPlan(job.workspace, editor, folder, settings, execute) : unrealPlan(job.workspace, editor, folder, settings));
    await mkdir(outputRoot, { recursive: true, mode: 0o700 });
    await mkdir(folder, { mode: 0o700 });
    try {
      await execute(editor, plan.args, { cwd: job.workspace, windowsHide: true, timeout: 20 * 60_000, maxBuffer: 4 * 1024 * 1024 });
    } catch (error) {
      throw new Error(`${engineInfo.name} exited without completing successfully. Inspect its editor log in ${folder}.`, { cause: error });
    }
    let report;
    let counts;
    try {
      report = await boundedRead(join(folder, plan.reportFile), 'editor test report');
      counts = plan.verify(report.toString('utf8'), plan.suite);
    } catch (error) {
      throw new Error(`${error.message} Inspect the editor evidence in ${folder}.`, { cause: error });
    }
    const result = { engine, version: plan.version, descriptor: plan.descriptor, suite: plan.suite, mode: plan.mode, ...counts,
      reportFile: plan.reportFile, sha256: createHash('sha256').update(report).digest('hex') };
    return { status: 'completed', answer: `${engineInfo.name} ${plan.version} passed ${counts.passed} test(s) in ${plan.suite}.`,
      outputDirectory: folder, data: { engineTest: result } };
  }
  return { ...createLocalWorker({ jobs, perform, clock }), async ready() { await installedEditor(); return true; } };
}

export async function verifyEditorReport(directory, test) {
  const supported = { unity: 'results.xml', unreal: 'index.json' };
  if (!test || !Object.hasOwn(supported, test.engine) || supported[test.engine] !== test.reportFile) {
    throw new StudioError('Choose a report from a completed editor test.', 400);
  }
  const bytes = await boundedRead(join(directory, test.reportFile), 'saved editor test report').catch(() => {
    throw new StudioError('The saved editor test report is missing or unreadable.', 409);
  });
  if (createHash('sha256').update(bytes).digest('hex') !== test.sha256) throw new StudioError('The saved editor test report changed after the mission.', 409);
}
