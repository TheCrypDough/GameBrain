import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createLocalWorker } from './local-worker.mjs';
import { createOllamaBackend } from './ollama-runner.mjs';
import { createOmarchyModel } from './omarchy-model.mjs';
import { createLmStudioModel } from './lm-studio-model.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const modelTrialSpecialist = { id: 'gamebrain-model-trial', name: 'Local model prototype trial', actions: ['build'] };
export const modelTrialProviders = { ollama: 'Ollama', omarchy: 'Omarchy', 'lm-studio': 'LM Studio' };
const maxHtml = 32 * 1024;
const system = 'Build one original small playable browser game from the supplied brief. ' +
  'Use a single index.html with inline CSS and JavaScript. Use no external assets, imports, URLs or libraries. ' +
  'Include a clear objective, controls that work with keyboard or on-screen buttons, a visible result and a way to play again. ' +
  'Return a JSON object with a single key html containing the full HTML document, beginning with <!doctype html>.';
const format = Object.freeze({ type: 'object', required: ['html'], additionalProperties: false,
  properties: { html: { type: 'string' } } });
const hash = value => createHash('sha256').update(value).digest('hex');

export function modelTrialInput(ref, brief) {
  const messages = [{ role: 'system', content: system }, { role: 'user', content: required(brief, 'Trial brief', 1800) }];
  return { ...ref, messages, format, promptSha256: hash(JSON.stringify(messages)) };
}

export function sliceTrialPrompt({ brief, design, gameplay, playability }) {
  return [design.trim(), ...(brief ? [`## Canvas brief\n\n${brief.body}`] : []),
    `## Gameplay Designer handoff\n\n${gameplay}`, `## Playability Specialist handoff\n\n${playability}`].join('\n\n');
}

export function sliceTrialInput(ref, source) {
  const messages = [
    { role: 'system', content: system + ' Build only the first playable slice. The owner’s saved design and acceptance criteria take precedence. '
      + 'Use the specialist handoffs for implementation and expected playtest behavior.' },
    { role: 'user', content: sliceTrialPrompt(source) }
  ];
  return { ...ref, messages, format, promptSha256: hash(JSON.stringify(messages)),
    slice: { missionId: source.missionId, designVersion: source.designVersion } };
}

export function readTrialModels(json, address, lmStudioOptions) {
  const invalid = () => new Error('Set GAMEBRAIN_TRIAL_MODELS to a JSON map of 2–6 distinct local model IDs with provider and model.');
  let config;
  try { config = JSON.parse(json); } catch { throw invalid(); }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw invalid();
  const entries = Object.entries(config);
  if (entries.length < 2 || entries.length > 6) throw invalid();
  const used = new Set();
  return new Map(entries.map(([id, entry]) => {
    if (!/^[a-z][a-z0-9-]{0,31}$/u.test(id) || !entry || typeof entry.model !== 'string'
      || !Object.hasOwn(modelTrialProviders, entry.provider) || Object.keys(entry).length !== 2) throw invalid();
    const ref = entry.provider + '/' + entry.model;
    if (used.has(ref)) throw invalid();
    used.add(ref);
    const backend = entry.provider === 'ollama' ? createOllamaBackend({ model: entry.model, address })
      : entry.provider === 'lm-studio' ? createLmStudioModel({ model: entry.model, ...lmStudioOptions })
      : createOmarchyModel({ model: entry.model });
    return [id, backend];
  }));
}

function prototypeHtml(completion) {
  try {
    if (!completion?.complete || completion.message?.role !== 'assistant' || completion.message?.tool_calls?.length) throw new Error();
    const parsed = JSON.parse(completion.message.content);
    if (Object.keys(parsed).length !== 1 || typeof parsed.html !== 'string') throw new Error();
    const html = parsed.html.trim();
    if (Buffer.byteLength(html) > maxHtml || !/^<!doctype html>/iu.test(html) || !/<script(?:\s|>)/iu.test(html) ||
        !/<\/html>$/iu.test(html)) throw new Error();
    return html;
  } catch {
    throw new Error('The model did not return a complete browser prototype. Use a smaller brief or a different local model.');
  }
}

export function createModelTrial({ jobs, backends, webBuilds, clock = Date.now }) {
  function target(trial) {
    const backend = backends.get(trial?.id);
    if (!backend || trial.provider !== backend.provider || trial.model !== backend.model || !/^[a-f0-9]{64}$/u.test(trial.digest)) {
      throw new StudioError('The selected trial model changed. Draft a new model trial.', 409);
    }
    return backend;
  }

  async function perform(job) {
    const trial = job.input;
    const backend = target(trial);
    if (trial.promptSha256 !== hash(JSON.stringify(trial.messages))) throw new Error('The saved trial prompt changed.');
    if (trial.digest !== await backend.installedDigest()) throw new Error('The installed trial model changed after the mission was drafted.');
    const started = performance.now();
    const completion = await backend.complete({ digest: trial.digest, messages: trial.messages, format: trial.format,
      structured: true, prototype: trial.slice ? 'slice' : true });
    const elapsedMs = Math.max(1, Math.round(performance.now() - started));
    if (trial.digest !== await backend.installedDigest()) throw new Error('The installed trial model changed during generation.');
    const html = prototypeHtml(completion);
    const modelTrial = { provider: trial.provider, model: trial.model, digest: trial.digest,
      promptSha256: trial.promptSha256, elapsedMs, ...(trial.slice && { slice: trial.slice }) };
    return webBuilds.assemble([{ path: 'index.html', content: Buffer.from(html) }], build => ({
      status: 'completed',
      answer: modelTrialProviders[trial.provider] + ' ' + trial.model + ' produced a private browser prototype for playtesting.',
      data: { browserBuild: { ...build, modelTrial } }
    }));
  }

  const worker = createLocalWorker({ jobs, perform, clock });
  return {
    ...worker,
    options: [...backends].map(([id, backend]) => ({ id, label: modelTrialProviders[backend.provider] + ' · ' + backend.model })),
    async draft(baseline, candidate) {
      if (baseline === candidate || !backends.has(baseline) || !backends.has(candidate)) {
        throw new StudioError('Choose two different configured local trial models.');
      }
      try {
        const refs = await Promise.all([baseline, candidate].map(async id => {
          const { provider, model, installedDigest } = backends.get(id);
          const digest = await installedDigest();
          return { id, provider, model, digest };
        }));
        for (const ref of refs) target(ref);
        if (refs[0].provider === refs[1].provider && refs[0].digest === refs[1].digest) {
          throw new StudioError('Choose two distinct model installations for the trial.', 409);
        }
        return refs;
      } catch (error) {
        if (error instanceof StudioError) throw error;
        throw new StudioError('Start both configured local models before drafting the trial.', 409);
      }
    },
    queue(request) {
      return worker.queue({ ...request, input: request.input.modelTrial });
    }
  };
}
