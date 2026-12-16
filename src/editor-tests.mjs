import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { dirname, isAbsolute, join, posix } from 'node:path';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { nativeArtifactLimits, sourceFilesDigest, stageSourceReplacement, stageWorkspace } from './staged-workspace.mjs';
import { regularFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { readUnityProjectVersion, unitySourceFolders, unityVersion, unityVersionFile, validateUnityPackages } from './unity-desktop.mjs';
import { unrealInvocation } from './unreal-command.mjs';

const runFile = promisify(execFile);
const unrealVersion = /^\d+\.\d+\.\d+$/u;
const maxReportBytes = 4 * 1024 * 1024;
export const unrealSourceFolders = ['Build', 'Config', 'Content', 'Platforms', 'Plugins', 'Shaders', 'Source'];

export const editorSpecialists = {
  unity: { id: 'gamebrain-unity', name: 'Local Unity test worker', actions: ['test'] },
  unreal: { id: 'gamebrain-unreal', name: 'Local Unreal test worker', actions: ['test'] }
};

export function editorRepairFile(path, engine) {
  const allowed = engine === 'unity' ? /^Assets\/.+\.cs$/u : /^Source\/.+\.(?:cpp|h|hpp|inl)$/u;
  if (typeof path !== 'string' || !allowed.test(path) || /(?:^|[\/._-])tests?(?:[\/._-]|$)/iu.test(path) || /Tests?\.[^.]+$/u.test(path)) {
    throw new StudioError('Choose a gameplay source file outside the editor test suite and build settings.');
  }
  return path;
}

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

function unrealProjectFolders(project) {
  const folders = [];
  for (const key of ['AdditionalPluginDirectories', 'AdditionalRootDirectories']) {
    if (project[key] === undefined) continue;
    if (!Array.isArray(project[key])) throw new Error(`Use a list of project folders for ${key}.`);
    for (const entry of project[key]) {
      const relative = typeof entry === 'string' && entry.replaceAll('\\', '/');
      const normalized = relative && posix.normalize(relative).replace(/\/$/u, '');
      if (!normalized || normalized === '.' || normalized === '..' || normalized.startsWith('../') ||
          normalized.startsWith('/') || /[:%\x00-\x1f]/u.test(relative)) {
        throw new Error(`Keep ${key} within the staged Unreal project.`);
      }
      folders.push(normalized);
    }
  }
  return [...new Set(folders)].sort();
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

function checkedCases(cases, suite, label) {
  if (!cases.length || !cases.every(item => suiteMatches(item.name, suite)) ||
      new Set(cases.map(item => item.name)).size !== cases.length) {
    throw new Error(`${label} did not report a non-empty passing run or a complete failure for the configured test suite.`);
  }
  const failures = cases.filter(item => item.failed);
  return { outcome: failures.length ? 'failed' : 'passed', failed: failures.length,
    testsSha256: createHash('sha256').update(JSON.stringify(cases.map(item => item.name).sort())).digest('hex'),
    failures: failures.slice(0, 5).map(item => ({ name: item.name.slice(0, 240),
      ...(item.message && { message: item.message.trim().slice(0, 240) }) })) };
}

export function evaluateUnityReport(text, suite, includeFailures = false) {
  const xml = text.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/gu, '');
  const root = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?<test-run(\s[^>]+)>/u.exec(xml);
  if (!root || !/<\/test-run>\s*$/u.test(xml) || /<!DOCTYPE|<!ENTITY/u.test(xml)) throw new Error('Unity did not produce a complete NUnit test report.');
  const stats = attrs(root[1]);
  const total = xmlCount(stats, 'total');
  const passed = xmlCount(stats, 'passed');
  const failed = xmlCount(stats, 'failed');
  const cases = [...xml.matchAll(/<test-case(\s[^>]+)>/gu)].map(match => attrs(match[1]));
  if (includeFailures && !/<!DOCTYPE|<!ENTITY/u.test(text)) {
    const observed = [...text.replace(/<!--[\s\S]*?-->/gu, '').matchAll(/<test-case(\s[^>]*?)(?:\s*\/>|>([\s\S]*?)<\/test-case>)/gu)]
      .map(([, tag, body]) => ({ values: attrs(tag), message: /<message>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/message>/u.exec(body ?? '')?.[1] }));
    const results = observed.map(({ values, message }) => ({
      name: values.get('fullname'), result: values.get('result'), failed: values.get('result') === 'Failed', message
    }));
    if (total && total === passed + failed && cases.length === total && results.length === total &&
        results.every(item => item.result === 'Failed' || item.result === 'Passed') &&
        results.filter(item => item.failed).length === failed && stats.get('result') === (failed ? 'Failed' : 'Passed')) {
      return { passed, warnings: 0, ...checkedCases(results, suite, 'Unity') };
    }
    throw new Error('Unity did not report a complete pass or failure for the configured test suite.');
  }
  if (!total || total !== passed || failed || stats.get('result') !== 'Passed' || cases.length !== total
    || !cases.every(item => item.get('result') === 'Passed' && suiteMatches(item.get('fullname'), suite))) {
    throw new Error('Unity did not report a non-empty passing run for the configured test suite.');
  }
  return { passed, warnings: 0 };
}

export function evaluateUnrealReport(text, suite, includeFailures = false) {
  const report = JSON.parse(text.replace(/^\uFEFF/u, ''));
  const passed = count(report.succeeded) + count(report.succeededWithWarnings);
  const warnings = report.succeededWithWarnings;
  if (includeFailures) {
    const failed = count(report.failed);
    if (count(report.notRun) || count(report.inProcess) || !Array.isArray(report.tests) || report.tests.length !== passed + failed ||
        !report.tests.every(item => Number.isSafeInteger(item.warnings) && item.warnings >= 0 &&
          (item.state === 'Success' && item.errors === 0 || item.state === 'Fail' && Number.isSafeInteger(item.errors) && item.errors > 0)) ||
        report.tests.filter(item => item.state === 'Success' && item.warnings > 0).length !== warnings ||
        report.tests.filter(item => item.state === 'Fail').length !== failed) {
      throw new Error('Unreal did not report a complete pass or failure for the configured automation suite.');
    }
    const cases = report.tests.map(item => ({ name: item.fullTestPath, failed: item.state === 'Fail',
      message: Array.isArray(item.entries) ? item.entries.map(entry => entry?.event)
        .find(event => event?.type === 'Error' && typeof event.message === 'string')?.message : undefined }));
    return { passed, warnings, ...checkedCases(cases, suite, 'Unreal') };
  }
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
  const descriptorBytes = await boundedRead(join(workspace, descriptor), descriptor, 64 * 1024);
  const project = JSON.parse(descriptorBytes.toString('utf8').replace(/^\uFEFF/u, ''));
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
  // The same three numbers can describe a preview and a release. Reject
  // explicit conflicts. A numeric match alone never proves release status.
  if (settings.editorChannel !== undefined && !['stable', 'preview'].includes(settings.editorChannel)) {
    throw new Error('Choose a stable or preview Unreal editor channel.');
  }
  if (settings.editorChannel === 'stable' && /(?:^|[^a-z])preview(?:$|[^a-z])/iu.test(build.BranchName ?? '')) {
    throw new Error('The Unreal editor reports a preview branch. Select the stable editor recorded by the project.');
  }
  return { descriptor, project, descriptorSha256: createHash('sha256').update(descriptorBytes).digest('hex'),
    ...(settings.editorChannel && { editorChannel: settings.editorChannel }),
    version, versionFile, versionSha256: createHash('sha256').update(versionBytes).digest('hex') };
}

async function unrealPlan(workspace, executable, folder, settings) {
  const { descriptor, project, descriptorSha256, version, versionFile, versionSha256 } = await readUnrealProject(workspace, executable, settings);
  const suite = required(settings.testSuite, 'Unreal automation suite', 160);
  if (!/^[A-Za-z0-9_][A-Za-z0-9_ .-]*$/u.test(suite)) throw new Error('Use a single named Unreal automation suite or test.');
  return { descriptor, project, descriptorSha256, mode: 'Editor automation', suite, version, versionFile, versionSha256,
    reportFile: 'index.json', verify: evaluateUnrealReport,
    args: [join(workspace, descriptor), '-unattended', '-nop4', '-NullRHI', '-nosound', '-NoSplash',
      `-ExecCmds=Automation RunTest ${suite};Quit`, `-ReportExportPath=${folder}`, `-abslog=${join(folder, 'editor.log')}`] };
}

async function compileStagedUnreal(workspace, plan, settings, execute, options) {
  const hasSource = await lstat(join(workspace, 'Source')).then(info => info.isDirectory(), error => {
    if (error.code !== 'ENOENT') throw error;
    return false;
  });
  if (!hasSource) return;
  const target = settings.editorTarget ?? plan.descriptor.replace(/\.uproject$/u, 'Editor');
  if (typeof target !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/u.test(target)) {
    throw new Error('Set editorTarget to the staged Unreal Editor target name.');
  }
  await boundedRead(join(workspace, 'Source', target + '.Target.cs'), 'Unreal Editor target', 64 * 1024);
  const windows = process.platform === 'win32';
  const platform = windows ? 'windows' : 'linux';
  const host = windows ? 'Win64' : process.platform === 'darwin' ? 'Mac' : 'Linux';
  const script = join(dirname(plan.versionFile), 'BatchFiles', windows ? 'Build.bat' : join(host, 'Build.sh'));
  const command = unrealInvocation(platform, script, [target, host, 'Development',
    `-Project=${join(workspace, plan.descriptor)}`, '-NoHotReloadFromIDE'], options.env ?? process.env);
  await execute(command.file, command.args, { ...options, windowsVerbatimArguments: command.windowsVerbatimArguments });
}

export function stageEditorProject(workspace, staged, state, recipe) {
  const { engine } = recipe;
  const roots = engine === 'unity' ? unitySourceFolders : [...unrealSourceFolders, recipe.descriptor, ...recipe.additionalFolders];
  const included = [...roots, `gamebrain-${engine}.json`];
  return stageWorkspace(workspace, staged, state, (name, parent) => {
    const path = [...parent, name].join('/');
    return name === '.git' || !included.some(root => path === root || path.startsWith(root + '/') || root.startsWith(path + '/')) ||
      engine === 'unreal' && parent.length === 2 && parent[0] === 'Plugins' && ['Intermediate', 'Saved', 'DerivedDataCache'].includes(name);
  }, nativeArtifactLimits);
}

export function editorTestReference({ id, mission_id, evidence }) {
  const { engine, version, sha256, candidateSha256, testsSha256 } = evidence;
  return { id, missionId: mission_id, engine, version, reportSha256: sha256, candidateSha256, testsSha256 };
}

export function createEditorTestRunner({ engine, executable, jobs, outputRoot, studioState, execute = runFile, clock = Date.now }) {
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
  const settingsName = `gamebrain-${engine}.json`;
  const sha = bytes => createHash('sha256').update(bytes).digest('hex');
  async function performTest(job, workspace, editor, folder, files, settingsSha256, env) {
    const settings = await readJson(join(workspace, settingsName), settingsName, 4096);
    const recipe = job.input.editorCheck;
    const original = recipe?.baseline;
    const selection = original?.replaySelection ? { ...settings, testSuite: original.suite, testPlatform: original.mode } : settings;
    const plan = await (engine === 'unity' ? unityPlan(workspace, editor, folder, selection, execute) : unrealPlan(workspace, editor, folder, selection));
    const candidate = job.input.editorCandidate;
    if (recipe && (settingsSha256 !== recipe.settingsSha256 || editor !== recipe.editor ||
      plan.version !== recipe.version || plan.versionSha256 !== recipe.versionSha256 || plan.descriptorSha256 !== recipe.descriptorSha256)) {
      throw new Error('The project descriptor, editor test settings or executable changed after review.');
    }
    const sourceSha256 = files && sourceFilesDigest(files);
    if (original && (plan.version !== original.version || plan.suite !== original.suite ||
        plan.mode !== original.mode || plan.versionSha256 !== original.versionSha256)) {
      throw new Error('The editor version or test suite differs from the original run.');
    }
    const stagedChange = candidate && await stageSourceReplacement(workspace, files, candidate, nativeArtifactLimits);
    const options = { cwd: workspace, windowsHide: true, timeout: 20 * 60_000, maxBuffer: 4 * 1024 * 1024, ...(env && { env }) };
    if (recipe && engine === 'unity') await validateUnityPackages(workspace, false);
    if (recipe && engine === 'unreal') {
      for (const folder of unrealProjectFolders(plan.project)) {
        if (!(await lstat(join(workspace, folder))).isDirectory()) throw new Error('An Unreal dependency folder was absent from the staged project.');
      }
      await compileStagedUnreal(workspace, plan, settings, execute, options);
    }
    await mkdir(folder, { mode: 0o700 });
    let exit;
    try {
      await execute(editor, plan.args, options);
    } catch (error) {
      if (!recipe || !Number.isInteger(error.code) || error.killed || error.signal) {
        throw new Error(`${engineInfo.name} exited without completing successfully. Inspect its editor log in ${folder}.`, { cause: error });
      }
      exit = error;
    }
    let report;
    let counts;
    try {
      report = await boundedRead(join(folder, plan.reportFile), 'editor test report');
      counts = plan.verify(report.toString('utf8'), plan.suite, Boolean(recipe));
      if (exit && counts.outcome !== 'failed') throw new Error('The editor exited unsuccessfully despite its report.');
      if (original && counts.testsSha256 !== original.testsSha256) throw new Error('The candidate ran a different set of tests.');
    } catch (error) {
      throw new Error(`${error.message} Inspect the editor evidence in ${folder}.`, { cause: error });
    }
    const result = { engine, platform: process.platform, version: plan.version, descriptor: plan.descriptor, suite: plan.suite, mode: plan.mode, ...counts,
      ...(engine === 'unreal' && settings.editorChannel && { editorChannel: settings.editorChannel }),
      reportFile: plan.reportFile, sha256: sha(report),
      ...(recipe && { settingsSha256, editor, sourceSha256, candidateSha256: sourceFilesDigest(files), versionSha256: plan.versionSha256,
        ...(stagedChange && { stagedChange }) }) };
    if (counts.outcome === 'failed') return { status: 'completed', answer: `${engineInfo.name} recorded ${counts.failed} failed test(s) in ${plan.suite}.`,
      outputDirectory: folder, data: { editorCheck: result } };
    return { status: 'completed', answer: `${engineInfo.name} ${plan.version} passed ${counts.passed} test(s) in ${plan.suite}.`,
      outputDirectory: folder, data: { engineTest: result, ...(recipe && { editorCheck: result }) } };
  }
  async function perform(job) {
    if (job.action !== 'test' || await realpath(job.workspace) !== job.workspace) throw new Error('Confirm the approved editor test workspace.');
    const editor = await installedEditor();
    await mkdir(outputRoot, { recursive: true, mode: 0o700 });
    const folder = join(outputRoot, job.id);
    const recipe = job.input.editorCheck;
    if (!recipe) return performTest(job, job.workspace, editor, folder);
    if (!studioState) throw new Error('Configure Studio state for staged editor tests.');
    if (recipe.baseline?.reportId) {
      const { reportId, reportFile, sha256: reportSha256 } = recipe.baseline;
      if (!/^[a-f0-9]{64}$/u.test(reportId)) throw new Error('Choose a saved editor regression report.');
      const original = join(await realpath(outputRoot), reportId);
      if (await realpath(original).catch(() => null) !== original) throw new Error('The original editor report is unavailable.');
      await verifyEditorReport(original, { engine, reportFile, sha256: reportSha256 });
    }
    const state = await realpath(studioState);
    const scratchRoot = join(state, 'editor-test-work');
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(await realpath(scratchRoot), '.editor-work-'));
    try {
      const workspace = join(scratch, 'project');
      const files = await stageEditorProject(job.workspace, workspace, state, recipe);
      if (recipe.sourceSha256 && sourceFilesDigest(files) !== recipe.sourceSha256) {
        throw new Error('The editor retest source changed after review. Draft a new retest from the current workspace.');
      }
      const settingsSha256 = files.find(file => file.path === settingsName)?.sha256;
      return await performTest(job, workspace, editor, folder, files, settingsSha256);
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
  return { ...createLocalWorker({ jobs, perform, clock }), async ready() { await installedEditor(); return true; },
    canStage: Boolean(studioState),
    async testStaged(workspace, folder, files, recipe, env) {
      const settingsSha256 = files.find(file => file.path === settingsName)?.sha256;
      return (await performTest({ input: { editorCheck: recipe } }, workspace, await installedEditor(), folder,
        files, settingsSha256, env)).data.editorCheck;
    },
    async draft(workspace, { freezeSource = false } = {}) {
      try {
        const editor = await installedEditor();
        const bytes = await boundedRead(join(workspace, settingsName), settingsName, 4096);
        const settings = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, ''));
        const plan = engine === 'unreal' ? await unrealPlan(workspace, editor, outputRoot, settings)
          : await unityPlan(workspace, editor, outputRoot, settings, execute);
        const { descriptor, version, versionSha256, descriptorSha256, suite, mode } = plan;
        const additionalFolders = engine === 'unreal' ? unrealProjectFolders(plan.project) : [];
        const environment = Object.keys(settings).sort().filter(key => key !== 'testSuite' && key !== 'testPlatform')
          .map(key => [key, settings[key]]);
        const settingsIdentity = sha(JSON.stringify(environment));
        const recipe = { engine, editor, settingsSha256: sha(bytes), settingsIdentity, descriptor, version, versionSha256, descriptorSha256, suite, mode, additionalFolders,
          ...(engine === 'unreal' && settings.editorChannel && { editorChannel: settings.editorChannel }) };
        if (freezeSource) {
          const files = await stageEditorProject(workspace, null, await realpath(studioState), recipe);
          if (files.find(file => file.path === settingsName)?.sha256 !== recipe.settingsSha256) {
            throw new Error('The editor test settings changed while reviewing the source.');
          }
          recipe.sourceSha256 = sourceFilesDigest(files);
        }
        return recipe;
      } catch (error) {
        throw new StudioError('Could not draft the editor check. Confirm the configured editor, project and test suite. ' + error.message, 409);
      }
    } };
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
