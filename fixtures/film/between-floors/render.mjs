// Rebuild the original offline example without a Studio, account or media library.
import { constants, copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { renderStage } from '../../../src/animatic-render.mjs';
import { assemblePlayableFilm, validateFilm } from '../../../src/playable-film.mjs';
import { createReviewMedia } from '../../../src/review-media.mjs';
import { createWebBuilds } from '../../../src/web-build.mjs';

const labels = ['The last lift', 'Sunrise', 'The midnight train'];

if (!process.argv[2]) throw new Error('Choose a new folder for the playable film.');
const output = resolve(process.argv[2]);
const work = await mkdtemp(join(tmpdir(), 'gamebrain-between-floors-'));
try {
  const reviewMedia = createReviewMedia({ storageDirectory: join(work, 'renders') });
  const storageDirectory = join(work, 'assembled');
  const webBuilds = createWebBuilds({ storageDirectory });
  const executablePath = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const scenes = [], renders = new Map();
  for (const [i, label] of labels.entries()) {
    const id = 's' + (i + 1);
    const shot = { scene: ['lift', 'reveal', 'arrival'][i], move: 'still', sound: ['clock', 'bell', 'train'][i],
      cue: 'start', seconds: i ? 6 : 7 };
    const clip = await renderStage([shot], 'landscape', work, { executablePath, filename: id });
    const preview = await reviewMedia.retainRender(clip);
    renders.set(preview.id, { id: preview.id, title: label, preview });
    scenes.push({ id, label, renderId: preview.id, choices: [] });
  }
  scenes[0].choices = [{ label: 'Ring the bell', next: 's2' }, { label: 'Stay silent', next: 's3' }];
  scenes[0].timing = { next: 's3', mode: 'during', seconds: 5 };
  const graph = { title: 'Between Floors', opening: 's1', scenes };
  validateFilm(graph);
  const build = await assemblePlayableFilm({ graph, renders }, { webBuilds, reviewMedia }, build => build);
  await webBuilds.verify(build);
  await mkdir(output);
  await mkdir(join(output, 'media'));
  for (const file of build.files) {
    await copyFile(join(storageDirectory, build.id, file.path), join(output, file.path), constants.COPYFILE_EXCL);
  }
  console.log(join(output, 'index.html'));
} finally {
  await rm(work, { recursive: true, force: true, maxRetries: 3 });
}
