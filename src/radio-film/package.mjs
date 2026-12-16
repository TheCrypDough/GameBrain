import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageThreeFiles } from '../environment-three.mjs';
import { portableWorld } from '../portable-world.mjs';
import { saveSnapshot } from '../private-media.mjs';
import { episodeDigest, sourceChanged } from './scene.mjs';

const weather = name => new URL('../../fixtures/three/weather-signal/' + name, import.meta.url);
const here = name => new URL(name, import.meta.url);

// Use the same trusted water, trawlers and controls on every target. Only the
// media and a JSON document enter the player. Neither is executable source.
export async function packRadioFilm({ story, scene }, { reviewMedia, webBuilds }) {
  const scratch = await mkdtemp(join(tmpdir(), 'gamebrain-radio-'));
  try {
    const { preview, captions } = scene;
    const copy = await reviewMedia.withVerified(preview, (handle, info) =>
      saveSnapshot(handle, info, join(scratch, 'transmission.bin')));
    if (copy.sha256 !== preview.sha256 || copy.size !== preview.size) throw sourceChanged();
    const modules = ['station-view.mjs'];
    await stageThreeFiles(scratch, [
      [here('player.html'), 'index.html'], [here('player.mjs'), 'scene.mjs'],
      [here('../portable-data.mjs'), 'portable-data.mjs'],
      [here('../cinematic-player.mjs'), 'cinematic-player.mjs'], [weather('coast.mjs'), 'coast.mjs']
    ], modules);
    const view = (await readFile(weather('station-view.mjs'), 'utf8'))
      .replaceAll('import.meta.env.GAMEBRAIN_OFFLINE', 'true')
      .replaceAll('import.meta.env.BASE_URL', '"./"');
    if (view.includes('import.meta.env')) throw new Error('Review the new station variable for the portable build.');
    const style = await readFile(weather('station.css'), 'utf8') + '\n' + await readFile(here('player.css'), 'utf8');
    await writeFile(join(scratch, 'station-view.mjs'), view);
    await writeFile(join(scratch, 'player.css'), style);
    await writeFile(join(scratch, 'message.json'), JSON.stringify({ story, captions }));
    const output = await portableWorld({ directory: scratch, scratch, files: ['transmission.bin', 'message.json'], modules });
    return await webBuilds.snapshot(output, build => ({ ...build, provenance: {
      engine: 'three', source: 'radio-film', offlineHtml: true, episode: episodeDigest({ scene, story })
    } }));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
