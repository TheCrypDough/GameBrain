import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageThreeFiles } from '../environment-three.mjs';
import { portableWorld } from '../portable-world.mjs';
import { saveSnapshot } from '../private-media.mjs';
import { episodeDigest, sourceChanged } from '../radio-film/scene.mjs';
import { spokenParts } from './dialogue.mjs';

export async function packCharacterScene(plan, { reviewMedia, webBuilds, dialogueWave }) {
  const { scene, story, recordings } = plan;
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
    const speech = {};
    if (recordings) {
      if (!dialogueWave) throw new Error('Enable local FFmpeg to include spoken lines.');
      for (const key of Object.keys(spokenParts)) {
        if (!recordings[key]) continue;
        const { bytes, levels } = await dialogueWave(recordings[key]);
        const file = 'voice-' + key.toLowerCase() + '.bin';
        await writeFile(join(scratch, file), bytes);
        files.push(file);
        speech[key] = levels;
      }
    }
    const modules = [];
    await stageThreeFiles(scratch, [
      ['player.html', 'index.html'], ['player.css', 'player.css'], ['player.mjs', 'scene.mjs'],
      ['line-player.mjs', 'line-player.mjs'],
      ['set.mjs', 'set.mjs'], ['model.mjs', 'model.mjs'], ['look.mjs', 'look.mjs'],
      ['../cinematic-player.mjs', 'cinematic-player.mjs'], ['../portable-data.mjs', 'portable-data.mjs']
    ].map(([name, path]) => [new URL(name, import.meta.url), path]), modules);
    await writeFile(join(scratch, 'performance.json'), JSON.stringify({ story, captions: scene?.captions,
      ...(recordings && { speech }) }));
    const output = await portableWorld({ directory: scratch, scratch, files, modules });
    return await webBuilds.snapshot(output, build => ({ ...build, provenance: {
      engine: 'three', source: 'character-scene', offlineHtml: true, episode: episodeDigest(plan)
    } }));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
