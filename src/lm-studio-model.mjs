import { createHash } from 'node:crypto';
import { localChatCompletion, localModelPort, localModelRequest } from './local-model-http.mjs';

export function createLmStudioModel({ model, address = 'http://127.0.0.1:1234', key }) {
  const port = localModelPort(address, '/');
  if (!port) throw new Error('Set GAMEBRAIN_LM_STUDIO_ORIGIN to a local 127.0.0.1 HTTP origin.');
  if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,191}$/u.test(model)) {
    throw new Error('Set GAMEBRAIN_LM_STUDIO_MODEL to a loaded text model instance identifier.');
  }
  if (key !== undefined && !/^[A-Za-z0-9_.-]{1,256}$/u.test(key)) throw new Error('Set a valid LM Studio API token.');
  const endpoint = { port, key, label: 'Local LM Studio' };

  async function installedDigest() {
    const response = await localModelRequest({ ...endpoint, path: '/api/v1/models', timeout: 5000 });
    const matches = Array.isArray(response?.models) ? response.models.flatMap(entry => {
      if (entry?.type !== 'llm' || !['gguf', 'mlx'].includes(entry.format) || typeof entry.key !== 'string' || !entry.key ||
          !Number.isSafeInteger(entry.size_bytes) || entry.size_bytes <= 0 || !Array.isArray(entry.loaded_instances)) return [];
      return entry.loaded_instances.filter(instance => instance?.id === model && Number.isSafeInteger(instance.config?.context_length) &&
        instance.config.context_length > 0).map(instance => [entry, instance]);
    }) : [];
    if (matches.length !== 1) throw new Error('Load the configured LM Studio text model under its exact instance identifier.');
    const [[entry, instance]] = matches;
    const config = Object.entries(instance.config).sort(([a], [b]) => a.localeCompare(b));
    return createHash('sha256').update(JSON.stringify([port, entry.key, entry.format, entry.size_bytes,
      entry.architecture, entry.quantization?.name, entry.quantization?.bits_per_weight, entry.selected_variant, instance.id, config])).digest('hex');
  }

  return { provider: 'lm-studio', model, installedDigest, async complete({ digest, ...request }) {
    if (digest !== await installedDigest()) throw new Error('The loaded LM Studio model changed before the task started.');
    const result = await localChatCompletion(endpoint, model, request);
    if (digest !== await installedDigest()) throw new Error('The loaded LM Studio model changed during the task.');
    return result;
  } };
}
