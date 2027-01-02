import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hasFlightCourse, hasSeaLaunch } from './flight-source.mjs';
import { withGodotGame } from './godot-flight.mjs';
import { savedGameSource, savedGameFiles } from './levels/player-build.mjs';
import { isStoryBuild } from './story-game.mjs';
import { storyProject } from './story-project.mjs';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

async function stageRuntime(directory, files, use) {
  for (const [name, bytes] of Object.entries(files)) {
    if (!/^(?:sounds\/)?[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/u.test(name)) throw new Error('Unexpected game source path.');
    if (name.startsWith('sounds/')) await mkdir(join(directory, 'sounds'), { recursive: true });
    await writeFile(join(directory, name), bytes, { flag: 'wx', mode: 0o600 });
  }
  return await use(await realpath(directory));
}

export async function withStagedRuntime(scratchRoot, files, use) {
  await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
  const directory = await mkdtemp(join(scratchRoot, 'player-stage-'));
  try {
    return await stageRuntime(directory, files, use);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 4 });
  }
}

// Generate only the same fixed runtimes and validated data offered by the private player.
// Recreate them at dispatch so the package check can compare the entire approved source.
export async function withPlayerProject({ store, webBuilds, libraryFiles, scratchRoot, android = false, webOnly = false }, { projectId, revisionId, manifest, signal }, use) {
  const { build } = store.revisionWebBuild(projectId, revisionId);
  if (webBuildFingerprint(build) !== manifest) throw new StudioError('Reopen the private player to review this version.', 409);
  const saved = savedGameSource(store, projectId, revisionId, build);
  if (saved) {
    if (android) throw new StudioError('Choose a desktop build for this saved game.', 409);
    return withStagedRuntime(scratchRoot, {}, async directory => {
      const files = await savedGameFiles({ store, webBuilds, libraryFiles }, projectId, build, saved, directory, signal);
      return stageRuntime(directory, files, use);
    });
  }
  if (webOnly) throw new StudioError('Choose a saved Level or Rule Lab game to build for the Web.', 409);
  if (isStoryBuild(build)) {
    const { files } = await storyProject(webBuilds, build, true, { desktopOnly: !android });
    return withStagedRuntime(scratchRoot, files, use);
  }
  const name = hasSeaLaunch(build) ? 'launch' : hasFlightCourse(build) ? 'flight' : null;
  if (!name) throw new StudioError('Choose a saved level, Rule Lab game, illustrated story, boat game or flight course.', 409);
  const selection = store.library.pinnedEnvironment(projectId, build.provenance.environmentVersion);
  return withGodotGame({ selection, webBuilds, libraryFiles, scratchRoot, build, desktopOnly: !android }, name, ({ directory, runtime, receipt }) =>
    stageRuntime(directory, { ...runtime, [name + '-build.json']: Buffer.from(JSON.stringify(receipt, null, 2) + '\n') }, use));
}
