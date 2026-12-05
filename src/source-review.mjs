import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { createOllamaBackend } from './ollama-runner.mjs';
import { reviewWithCodex } from './openbot-source/local-review-turn.mjs';
import { StudioError, required } from './studio-fields.mjs';
import { inside, readChunks, regularFile } from './studio-files.mjs';

export const sourceSpecialist = { id: 'gamebrain-codex-source-review', name: 'Project Source Review Specialist', actions: ['plan'] };
export const sourceReviewLimits = { files: 6, pathList: 1500, question: 700, bytes: 12 * 1024 };
const execute = promisify(execFile);
const textFormats = new Set(['.c', '.cc', '.cpp', '.h', '.hpp', '.cs', '.java', '.kt', '.kts', '.swift', '.m', '.mm', '.gd', '.gml',
  '.go', '.html', '.css', '.js', '.jsx', '.mjs', '.ts', '.tsx', '.rb', '.rs', '.lua', '.py', '.txt', '.md', '.ini', '.cfg', '.toml',
  '.json', '.xml', '.yaml', '.yml', '.uproject', '.uplugin', '.gdshader', '.shader', '.hlsl', '.glsl', '.frag', '.vert', '.tscn',
  '.tres', '.godot', '.unity', '.prefab', '.asset', '.usda', '.ink', '.yarn']);

async function readSelected(workspace, paths) {
  if (!paths.length || paths.length > sourceReviewLimits.files || new Set(paths).size !== paths.length) {
    throw new StudioError(`Choose one to ${sourceReviewLimits.files} different project files.`);
  }
  const results = [];
  let remaining = sourceReviewLimits.bytes;
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  for (const path of paths) {
    const parts = path.split('/');
    if (!textFormats.has(extname(path).toLowerCase()) || parts.some(part => !part || part.startsWith('.') ||
      /[\\:\u0000-\u001f\u007f]/u.test(part))) throw new StudioError('Use relative paths to supported project text files.');
    let handle;
    try {
      const candidate = join(workspace, ...parts);
      const actual = await realpath(candidate);
      if (!inside(workspace, actual)) throw new Error();
      const file = await regularFile(actual);
      handle = file.handle;
      if (!file.info.size || file.info.size > remaining) throw new Error();
      const chunks = [];
      for await (const chunk of readChunks(handle, 0, file.info.size - 1)) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const source = utf8.decode(bytes);
      const current = await handle.stat();
      if (source.includes('\0') || current.size !== file.info.size || current.ctimeMs !== file.info.ctimeMs ||
        current.mtimeMs !== file.info.mtimeMs || await realpath(candidate) !== actual) throw new Error();
      remaining -= bytes.length;
      results.push({ file: { path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }, source });
    } catch {
      throw new StudioError('Select readable UTF-8 text files within this project, up to 12 KiB combined.', 409);
    } finally {
      await handle?.close();
    }
  }
  return results;
}

export function createSourceReviewRunner({ jobs, scratchRoot, model, address,
  executable = process.env.GAMEBRAIN_CODEX ?? (process.platform === 'win32' ? 'codex.exe' : 'codex'), open }) {
  if (!['codex', 'codex.exe'].includes(executable) && !isAbsolute(executable)) {
    throw new Error('Set GAMEBRAIN_CODEX to Codex on PATH or the absolute path to the native executable.');
  }
  const backend = createOllamaBackend({ model, address });
  async function availableDigest() {
    const [, digest] = await Promise.all([
      execute(executable, ['--version'], { timeout: 5000, maxBuffer: 64 * 1024, windowsHide: true }), backend.installedDigest()
    ]);
    return digest;
  }

  function validate(input) {
    if (!input || !Array.isArray(input.files) || !input.files.length || typeof input.model !== 'string' || !input.model ||
      typeof input.question !== 'string' || !input.question.trim() || input.question.length > sourceReviewLimits.question ||
      typeof input.digest !== 'string' || !/^[a-f0-9]{64}$/u.test(input.digest)) {
      throw new StudioError('Draft a source review in Workbench with files selected from the project.', 409);
    }
  }

  async function perform(job) {
    const sourceReview = job.input.sourceReview;
    validate(sourceReview);
    if (sourceReview.model !== model) throw new Error('The configured local model changed. Draft a new source review.');
    const selected = await readSelected(job.workspace, sourceReview.files.map(file => file.path));
    if (selected.some(({ file }, index) => file.sha256 !== sourceReview.files[index].sha256 || file.bytes !== sourceReview.files[index].bytes)) {
      throw new Error('The project files changed after this review was drafted. Draft a new review for the current bytes.');
    }
    if (await backend.installedDigest() !== sourceReview.digest) throw new Error('The local model changed. Draft a new source review.');
    const payload = { question: sourceReview.question, ...(sourceReview.finding && { finding: sourceReview.finding }),
      files: selected.map(({ file, source }) => ({ path: file.path, source })) };
    const answer = await reviewWithCodex({ scratchRoot, executable, model, port: backend.port, payload, open });
    if (await backend.installedDigest() !== sourceReview.digest) throw new Error('The local model changed during the review.');
    return { status: 'completed', answer };
  }

  const worker = createLocalWorker({ jobs, perform });
  return {
    ...worker, validate,
    async ready() { return Boolean(await availableDigest()); },
    async draft(workspace, input) {
      const paths = required(input.paths, 'Project files', sourceReviewLimits.pathList).split(/\r?\n/u).map(path => path.trim()).filter(Boolean);
      const question = required(input.question, 'Review question', sourceReviewLimits.question);
      const [files, digest] = await Promise.all([readSelected(workspace, paths), availableDigest().catch(() => {
        throw new StudioError('Make native Codex and the configured Ollama text model available on this host.', 409);
      })]);
      return { files: files.map(({ file }) => file), model, digest, question };
    },
    queue(task) {
      const { sourceReview } = task.input;
      return worker.queue({ ...task, input: { sourceReview, model: sourceReview.model, digest: sourceReview.digest, provider: 'codex-local' } });
    }
  };
}
