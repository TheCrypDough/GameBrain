import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { runGodotSmoke } from './godot-smoke.mjs';
import { checkGodotExportPreset, readGodotExportPlan, runGodot } from './godot-web.mjs';
import { archiveIOSProject, freezeIOSDeviceArchive, iosArchiveCommand, iosBundleId, iosWorkerEnvironment, xcrunPath } from './ios-simulator.mjs';
import { fingerprintFile, saveSnapshot } from './private-media.mjs';
import { describeWorkspace, nativeArtifactLimits, omitBrowserBuildSource, sourceFilesDigest, stageWorkspace } from './staged-workspace.mjs';
import { StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

const omit = omitBrowserBuildSource('godot');
const templateLimit = 2 * 1024 ** 3;
const identityPrefix = 'GameBrain iOS export identity: ';
const digest = /^[a-f0-9]{64}$/u;

async function templateFile(path, stagedPath) {
  if (!isAbsolute(path)) throw new Error('Use an absolute path for the worker’s iOS template.');
  const file = await regularFile(path).catch(() => null);
  if (!file) throw new Error('Install the matching Godot iOS export template or configure GAMEBRAIN_GODOT_IOS_TEMPLATE.');
  try {
    if (!file.info.size || file.info.size > templateLimit) throw new Error('Use a nonempty iOS template of up to 2 GiB.');
    return stagedPath ? await saveSnapshot(file.handle, file.info, stagedPath) : await fingerprintFile(file.handle, file.info);
  } finally {
    await file.handle.close();
  }
}

async function checkPreset(executable, scratch, project, preset, env, template) {
  const log = await checkGodotExportPreset(executable, scratch, project, preset, 'iOS', 'project-only', env, template);
  const line = log.split(/\r?\n/u).find(value => value.startsWith(identityPrefix));
  const { bundleId, title } = line ? JSON.parse(line.slice(identityPrefix.length)) : {};
  if (!iosBundleId.test(bundleId ?? '') || bundleId.length > 255 || typeof title !== 'string') {
    throw new Error('Choose a valid iOS bundle identifier and Godot project name.');
  }
  const scheme = title.normalize('NFKD').replace(/[^a-zA-Z0-9]/gu, '').slice(0, 70) || 'GodotGame';
  return { container: scheme + '.xcodeproj', scheme, app: scheme + '.app', bundleId };
}

const smokeResource = script => 'res://' + posix.normalize(script.replaceAll('\\', '/'));
const scratchRoot = state => join(state, 'godot-ios-work');

async function makeScratch(state) {
  const directory = scratchRoot(state);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  return mkdtemp(join(await realpath(directory), 'archive-'));
}

export async function draftGodotIOS(workspace, studioState, preset, godot, templateOverride) {
  if (process.platform !== 'darwin' || !studioState) throw new StudioError('Use a mapped Mac worker with Godot and Xcode to build for iOS.', 409);
  const settings = await readGodotExportPlan(workspace, preset ?? 'iOS');
  const scratch = await makeScratch(studioState);
  try {
    const env = iosWorkerEnvironment();
    const version = (await runGodot(godot.path, ['--version'], scratch, 30_000, env)).trim();
    const release = /^4\.\d+(?:\.\d+)?\.[a-z0-9]+(?:\.mono)?/u.exec(version)?.[0];
    if (!release) throw new Error('Use a Godot 4 editor with a matching iOS export template.');
    const path = templateOverride ?? join(homedir(), 'Library', 'Application Support', 'Godot', 'export_templates', release, 'ios.zip');
    const identity = await checkPreset(godot.path, scratch, workspace, settings.preset, env);
    const template = await templateFile(path);
    const inputs = await describeWorkspace(workspace, await realpath(studioState), omit, nativeArtifactLimits);
    const iosArchive = await freezeIOSDeviceArchive(identity);
    const godotIOS = { ...settings, template: { path, ...template } };
    const command = (...args) => ({ tool: 'godot', args: ['--headless', '--path', '{project}', ...args] });
    return { platform: 'ios', engine: 'godot', version, inputs, inputPaths: ['.'],
      configSha256: createHash('sha256').update(JSON.stringify({ iosArchive, godotIOS })).digest('hex'),
      selectedTools: { godot, xcrun: { path: xcrunPath } }, probe: { tool: 'godot', args: ['--version'], line: version },
      godotIOS, iosArchive, commands: { build: [command('--import'), command('--script', smokeResource(settings.script)),
        command('--export-release', settings.preset, '{xcode}/' + iosArchive.scheme + '.ipa'), iosArchiveCommand(iosArchive)] } };
  } catch (error) {
    throw new StudioError(`Godot for iOS is unavailable. ${error.message.slice(0, 430)}`, 409);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

async function packFile(path) {
  const { handle, info } = await regularFile(path);
  try {
    const magic = Buffer.alloc(4);
    if ((await handle.read(magic, 0, 4, 0)).bytesRead !== 4 || magic.toString() !== 'GDPC') {
      throw new Error('Godot did not export a project pack.');
    }
    return await fingerprintFile(handle, info);
  } finally {
    await handle.close();
  }
}

export async function buildGodotIOS(workspace, studioState, plan, output, current) {
  if (!isDeepStrictEqual(current, plan)) throw new Error('The reviewed Godot iOS inputs changed after review.');
  const { iosArchive, godotIOS, selectedTools, version } = plan;
  const scratch = await makeScratch(studioState);
  try {
    const project = join(scratch, 'source');
    const files = await stageWorkspace(workspace, project, studioState, omit, nativeArtifactLimits);
    const hash = path => files.find(file => file.path === path)?.sha256;
    if (sourceFilesDigest(files) !== plan.inputs.sha256 || hash('export_presets.cfg') !== godotIOS.presetHash ||
        hash('gamebrain-godot.json') !== godotIOS.settingsHash) throw new Error('The staged Godot source differs from the approved iOS build.');
    const pinnedTemplate = join(scratch, 'ios.zip');
    const template = await templateFile(godotIOS.template.path, pinnedTemplate);
    if (template.sha256 !== godotIOS.template.sha256 || template.size !== godotIOS.template.size) {
      throw new Error('The Godot iOS template changed after review.');
    }
    const executable = selectedTools.godot.path;
    const env = iosWorkerEnvironment();
    const identity = await checkPreset(executable, scratch, project, godotIOS.preset, env, pinnedTemplate);
    if (Object.entries(identity).some(([key, value]) => iosArchive[key] !== value)) throw new Error('The staged iOS identity changed.');
    await runGodot(executable, ['--headless', '--path', project, '--import'], project, 5 * 60_000, env);
    const smoke = await runGodotSmoke({ directory: project, entry: godotIOS.script, executable, env });
    if (smoke.version !== version || smoke.resource !== smokeResource(godotIOS.script)) throw new Error('Godot ran a different editor or smoke test.');
    const exported = join(scratch, 'xcode');
    await mkdir(exported);
    await runGodot(executable, ['--headless', '--path', project, '--export-release', godotIOS.preset,
      join(exported, iosArchive.scheme + '.ipa')], project, 5 * 60_000, env);
    const pack = iosArchive.scheme + '.pck';
    const expected = await packFile(join(exported, pack));
    const { directory, receipt } = await archiveIOSProject(exported, iosArchive, scratch);
    if (!isDeepStrictEqual(expected, await packFile(join(directory, 'Products', 'Applications', receipt.app, pack)))) {
      throw new Error('The iOS archive contains a different Godot project pack.');
    }
    await mkdir(output, { mode: 0o700 });
    await rename(directory, join(output, receipt.archive));
    return { ...receipt, godot: { preset: godotIOS.preset, presetSha256: godotIOS.presetHash, templateSha256: template.sha256,
      smoke: smoke.resource, xcode: iosArchive.version, pack, packSha256: expected.sha256 } };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export function checkGodotIOSReceipt(evidence, plan) {
  const proof = evidence.iosArchive?.godot;
  const config = plan.godotIOS;
  if (!config && proof === undefined) return;
  const pack = plan.iosArchive?.scheme + '.pck';
  const archivePath = `${evidence.iosArchive?.archive}/Products/Applications/${plan.iosArchive?.app}/${pack}`;
  if (!config || !proof || proof.preset !== config.preset || proof.presetSha256 !== config.presetHash ||
      proof.templateSha256 !== config.template.sha256 || proof.smoke !== smokeResource(config.script) || proof.xcode !== plan.iosArchive.version ||
      proof.pack !== pack || !digest.test(proof.packSha256 ?? '') ||
      !evidence.artifacts.some(file => file?.path === archivePath && file.bytes > 0 && file.symbolicLink === undefined && file.sha256 === proof.packSha256)) {
    throw new StudioError('The iOS archive differs from the reviewed Godot export and packed game.', 409);
  }
}
