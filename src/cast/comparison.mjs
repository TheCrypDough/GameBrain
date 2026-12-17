import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { stageThreeFiles } from '../environment-three.mjs';
import { portableWorld } from '../portable-world.mjs';
import { StudioError } from '../studio-fields.mjs';
import { readLook } from './look.mjs';
import { acting } from './model.mjs';
import { performanceSource } from './rehearsal.mjs';

const unavailable = () => new StudioError('Reopen the timing review and check the saved model and voice.', 409);

// Work from the same checked inputs as the editable rehearsal, but omit the
// GLB, project text, IDs, names, prompts, review notes and any publish route.
export async function comparisonFile(options) {
  const { projectId, cardId, fields, store, runner, libraryFiles } = options;
  const { take, review } = fields;
  if (!take || !review || Object.keys(fields).some(k => !['take','review','recording'].includes(k))) throw unavailable();
  function snapshot() {
    const { saved, model, voice } = performanceSource(options);
    const result = store.missions.syncReviews.resultFor(projectId, cardId, take, review);
    if (!result.question) throw unavailable();
    const { pose, look, levels } = saved.settings;
    if (!Object.hasOwn(acting, pose)) throw unavailable();
    const { version, peak, selected, changed } = result.measurement;
    const opening = levels.opening ?? levels;
    const source = levels.width ? { opening, width:levels.width } : opening;
    const data = { schema:1, look:readLook(look), pose, source, other:result.alternative, version,
      focus:peak?.frame ?? selected.frame, mark:selected.frame, changed, voiced:fields.recording !== undefined };
    return { fingerprint:saved.fingerprint, model, voice, data, result };
  }
  const before = snapshot();
  await libraryFiles.verify(before.model);
  const directory = await mkdtemp(join(tmpdir(),'gamebrain-timing-'));
  try {
    const modules = [];
    const inputs = ['readings.json'];
    await stageThreeFiles(directory, [
      ['comparison.html','index.html'], ['comparison.css','player.css'], ['comparison-player.mjs','scene.mjs'],
      ['model.mjs','model.mjs'], ['look.mjs','look.mjs'], ['../portable-data.mjs','portable-data.mjs']
    ].map(([src, dest]) => [new URL(src,import.meta.url),dest]), modules);
    await writeFile(join(directory,inputs[0]),JSON.stringify(before.data));
    if (before.data.voiced) {
      inputs.push('take.bin');
      await writeFile(join(directory,'take.bin'),await runner.portraitWave(before.voice));
    }
    const output = await portableWorld({ directory, scratch:directory, modules, files:inputs });
    const document = await readFile(join(output, 'index.html'));
    await libraryFiles.verify(before.model);
    if (before.voice) await libraryFiles.verify(store.library.version(before.voice.asset_id, before.voice.version_id));
    if (!isDeepStrictEqual(before, snapshot())) throw unavailable();
    return document;
  } finally {
    await rm(directory,{ recursive:true, force:true });
  }
}
