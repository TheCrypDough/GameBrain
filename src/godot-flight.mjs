import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { godotEnvironmentRuntime } from './environment-kit.mjs';
import { withFlightSource, withSeaSource } from './flight-source.mjs';
import { godotLaunchRuntime } from './godot-launch.mjs';
import { packageLibraryKit } from './library-kit.mjs';

async function godotFlightRuntime(fitted) {
  const runtime = await godotEnvironmentRuntime(fitted);
  const load = name => readFile(new URL('./environment/godot/' + name, import.meta.url));
  runtime['flight-game.gd'] = await load('flight-game.gd');
  runtime['flight-rules.gd'] = await load('flight-rules.gd');
  runtime['flight-game.tscn'] = await load('flight-game.tscn');
  runtime['smoke.gd'] = await load('flight-smoke.gd');
  runtime['gamebrain-godot.json'] = Buffer.from(JSON.stringify({ smokeScript: 'smoke.gd', startupMarker: 'GameBrain flight course ready.' }) + '\n');
  runtime['project.godot'] = Buffer.from(runtime['project.godot'].toString()
    .replace('GameBrain Environment', 'GameBrain Flight').replace('res://environment.tscn', 'res://flight-game.tscn'));
  runtime['export_presets.cfg'] = Buffer.from(runtime['export_presets.cfg'].toString()
    .replaceAll('include_filter="', 'include_filter="flight-course.json,alternate-weather.json,'));
  return runtime;
}

export const stageGodotFlight = (options, use) => stageGame(options, use, 'flight', withFlightSource, godotFlightRuntime);
export const stageGodotLaunch = (options, use) => stageGame(options, use, 'launch', withSeaSource, godotLaunchRuntime);

async function stageGame(options, use, name, withSource, createRuntime) {
  const { selection } = options;
  return withSource(options, async ({ scratch, directory, files, browserFingerprint }) => {
    const runtime = await createRuntime(Boolean(selection.timeline.profile.garment), Boolean(selection.timeline.geography), options.build.provenance.rescue);
    if (selection.timeline.geography?.traffic) runtime['import-traffic.py'] = await readFile(new URL('./blender/import-traffic.py', import.meta.url));
    const project = { ...runtime };
    const hashes = Object.fromEntries(Object.entries(project).map(([name, bytes]) => [name, createHash('sha256').update(bytes).digest('hex')]));
    for (const name of Object.keys(files)) project[name] = join(directory, name);
    const output = join(scratch, name + '.zip');
    await packageLibraryKit(output, project, name + '-build.json', {
      schema: 1, engine: 'Godot 4', source: 'Three.js', browserFingerprint,
      axisOrder: ['east', 'up', 'south'], files: { ...hashes, ...files },
      credit: selection.kit.credit, rights: selection.kit.rights
    });
    return await use(output);
  });
}
