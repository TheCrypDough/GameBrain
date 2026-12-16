import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageThreeFiles } from '../environment-three.mjs';
import { portableWorld } from '../portable-world.mjs';
import { saveSnapshot } from '../private-media.mjs';
import { hash, sourceChanged } from '../radio-film/scene.mjs';

export async function packCharacterScene({ scene, story }, { reviewMedia, webBuilds }) {
  const scratch = await mkdtemp(join(tmpdir(), 'gamebrain-dialogue-'));
  try {
    const files = ['performance.json'];
    if (scene) {
      const { preview } = scene;
      const copy = await reviewMedia.withVerified(preview, (handle, info) =>
        saveSnapshot(handle, info, join(scratch, 'opening.bin')));
      if (copy.sha256 !== preview.sha256 || copy.size !== preview.size) throw sourceChanged();
      files.push('opening.bin');
    }
    const modules = [];
    await stageThreeFiles(scratch, [
      ['player.html', 'index.html'], ['player.css', 'player.css'], ['player.mjs', 'scene.mjs'],
      ['set.mjs', 'set.mjs'], ['model.mjs', 'model.mjs'], ['look.mjs', 'look.mjs'],
      ['../cinematic-player.mjs', 'cinematic-player.mjs'], ['../portable-data.mjs', 'portable-data.mjs']
    ].map(([name, path]) => [new URL(name, import.meta.url), path]), modules);
    await writeFile(join(scratch, 'performance.json'), JSON.stringify({ story, captions: scene?.captions }));
    const output = await portableWorld({ directory: scratch, scratch, files, modules });
    return await webBuilds.snapshot(output, build => ({ ...build, provenance: {
      engine: 'three', source: 'character-scene', offlineHtml: true, episode: hash({ scene, story })
    } }));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
