import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blenderSceneWriter } from './blender-scene.mjs';
import { packageLibraryKit } from './library-kit.mjs';
import { readMultipartForm } from './multipart-form.mjs';
import { regularFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';

const script = fileURLToPath(new URL('./blender/import-nedo.py', import.meta.url));
const rolloutLimit = 112 * 1024 * 1024;
const metricsLimit = 256 * 1024;
const keys = new Set(['rollout', 'metrics', 'title', 'credit', 'rights']);
const invalid = 'Choose the rollout.npz and metrics.jsonl from the same completed NeDO run.';
const tooLarge = 'NeDO files can be up to 112 MiB for the rollout and 256 KiB for the metrics.';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function nedoFields(fields) {
  return { title: required(fields.title, 'Deformation title', 100),
    credit: required(fields.credit, 'Source credit', 200),
    rights: required(fields.rights, 'Usage rights', 400) };
}

export function createNedoIntake({ scratchRoot, blender }) {
  const bake = blenderSceneWriter(blender, script);
  let busy = false;

  async function bakeFiles(scratch, rollout, metrics, generation, sourceFiles = {}) {
    const blend = join(scratch, 'deformation.blend');
    const alembic = join(scratch, 'deformation.abc');
    const report = join(scratch, 'receipt.json');
    const bundle = join(scratch, 'deformation-kit.zip');
    async function digestInput(path, max) {
      const { handle, info } = await regularFile(path);
      try {
        if (info.size === 0 || info.size > max) throw new StudioError(tooLarge, 413);
        return digest(await handle.readFile());
      } finally { await handle.close(); }
    }
    const [rolloutSha, metricsSha] = await Promise.all([digestInput(rollout, rolloutLimit), digestInput(metrics, metricsLimit)]);
    let receipt;
    try {
      await bake(scratch, blend, [rollout, metrics, blend, alembic, report]);
      receipt = JSON.parse(await readFile(report, 'utf8'));
      if (receipt.schema !== 1 || receipt.rolloutSha256 !== rolloutSha || receipt.metricsSha256 !== metricsSha) {
        throw new Error('The Blender receipt does not match both source files.');
      }
      const { handle, info } = await regularFile(alembic);
      try {
        const header = Buffer.alloc(5);
        await handle.read(header, 0, header.length, 0);
        if (info.size < 16 || header.toString('ascii') !== 'Ogawa') throw new Error('Invalid Alembic cache.');
      } finally { await handle.close(); }
    } catch (error) {
      const detail = /^GameBrain NeDO: ([^\r\n]{1,220})$/mu.exec(error.stderr ?? '')?.[1];
      throw new StudioError(detail ?? 'Blender did not produce a verified deformation scene and Alembic cache.', 422);
    }
    if (generation) receipt.generation = generation;
    await packageLibraryKit(bundle, { 'deformation.abc': alembic, 'rollout.npz': rollout, 'metrics.jsonl': metrics, ...sourceFiles },
      'deformation.json', receipt);
    return [{ path: blend, filename: 'deformation.blend' }, { path: bundle, filename: 'deformation-kit.zip' }, receipt];
  }

  return {
    bakeFiles,
    async receive(request, retain) {
      if (busy) {
        request.resume();
        throw new StudioError('Another NeDO import is running. Retry after it finishes.', 409);
      }
      busy = true;
      let scratch;
      try {
        const form = await readMultipartForm(request, { fileLimit: rolloutLimit + metricsLimit, wrongForm: invalid,
          unreadable: invalid, tooLarge });
        for (const [key, value] of form) {
          if (!keys.has(key) || form.getAll(key).length !== 1 ||
              (key !== 'rollout' && key !== 'metrics' && typeof value !== 'string')) throw new StudioError(invalid);
        }
        const rollout = form.get('rollout');
        const metrics = form.get('metrics');
        if (!(rollout instanceof File) || !/\.npz$/iu.test(rollout.name) || !rollout.size ||
            !(metrics instanceof File) || !/\.jsonl$/iu.test(metrics.name) || !metrics.size) throw new StudioError(invalid);
        if (rollout.size > rolloutLimit || metrics.size > metricsLimit) throw new StudioError(tooLarge, 413);
        const fields = nedoFields(Object.fromEntries(form));
        await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
        scratch = await mkdtemp(join(scratchRoot, 'nedo-'));
        const rolloutPath = join(scratch, 'rollout.npz');
        const metricsPath = join(scratch, 'metrics.jsonl');
        await Promise.all([writeFile(rolloutPath, Buffer.from(await rollout.arrayBuffer()), { mode: 0o600 }),
          writeFile(metricsPath, Buffer.from(await metrics.arrayBuffer()), { mode: 0o600 })]);
        const files = await bakeFiles(scratch, rolloutPath, metricsPath);
        return await retain(fields, ...files);
      } finally {
        try { if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }); }
        finally { busy = false; if (!request.complete) request.resume(); }
      }
    }
  };
}
