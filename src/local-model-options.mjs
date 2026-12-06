import { createLmStudioModel } from './lm-studio-model.mjs';
import { createOllamaBackend } from './ollama-runner.mjs';
import { createOmarchyModel } from './omarchy-model.mjs';

export const localModelProviders = { ollama: 'Ollama', omarchy: 'Omarchy', 'lm-studio': 'LM Studio' };
const localModelOptionId = /^[a-z][a-z0-9-]{0,31}$/u;

export function readLocalModelOptions(json, address, lmStudioOptions, { variable, minimum, maximum }) {
  const invalid = () => new Error(`Set ${variable} to a JSON map of ${minimum}–${maximum} distinct local model IDs with provider and model.`);
  let config;
  try { config = JSON.parse(json); } catch { throw invalid(); }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw invalid();
  const entries = Object.entries(config);
  if (entries.length < minimum || entries.length > maximum) throw invalid();
  const used = new Set();
  return new Map(entries.map(([id, entry]) => {
    if (!localModelOptionId.test(id) || !entry || typeof entry.model !== 'string' ||
        !Object.hasOwn(localModelProviders, entry.provider) || Object.keys(entry).length !== 2) throw invalid();
    const name = `${entry.provider}/${entry.model}`;
    if (used.has(name)) throw invalid();
    used.add(name);
    const backend = entry.provider === 'ollama' ? createOllamaBackend({ model: entry.model, address })
      : entry.provider === 'lm-studio' ? createLmStudioModel({ model: entry.model, ...lmStudioOptions })
        : createOmarchyModel({ model: entry.model });
    return [id, backend];
  }));
}
