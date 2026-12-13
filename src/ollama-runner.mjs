import { localModelPort, localModelRequest } from './local-model-http.mjs';
import { createLocalTextRunner } from './local-text-runner.mjs';

export function createOllamaBackend({ model, address = 'http://127.0.0.1:11434', vision = false }) {
  const port = localModelPort(address, '/');
  if (!port) throw new Error('Set GAMEBRAIN_OLLAMA_ORIGIN to a local 127.0.0.1 HTTP origin.');
  if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u.test(model) || /cloud/i.test(model)) {
    throw new Error('Set GAMEBRAIN_OLLAMA_MODEL to an installed local model name.');
  }
  const ollamaRequest = (path, fields, timeout, signal) => localModelRequest({ port, path, label: 'Local Ollama', fields, timeout, signal });

  async function installedDigest() {
    const listed = await ollamaRequest('/api/tags', undefined, 2500);
    const selected = Array.isArray(listed?.models) && listed.models.find(item => item.name === model);
    if (!selected || !/^[a-f0-9]{64}$/u.test(selected.digest) || !Number.isSafeInteger(selected.size) || selected.size <= 0
      || selected.remote_model || selected.remote_host) throw new Error('The configured Ollama model is unavailable as a local model.');
    const metadata = await ollamaRequest('/api/show', { model }, 5000);
    if (metadata.remote_model || metadata.remote_host || metadata.details?.format !== 'gguf'
      || !metadata.capabilities?.includes('completion')) throw new Error('Choose a local GGUF Ollama model with text completion.');
    if (vision && !metadata.capabilities.includes('vision')) throw new Error('Choose an installed Ollama model with vision support.');
    return selected.digest;
  }

  async function complete({ messages, structured, consultation, specialistWork, hasGuides, format, dialogue, prototype, signal,
    storyboardFrame, moreFrames, retryFrame, clueRead, moreReadings }) {
    const options = storyboardFrame ? { num_ctx: 4096, num_predict: retryFrame ? 1536 : 512, temperature: 0 }
      : prototype ? { num_ctx: prototype === 'slice' ? 16384 : 6144, num_predict: 3600, temperature: 0 }
      : dialogue ? { num_ctx: 4096, num_predict: 130, temperature: 0.2 }
      : structured ? { num_ctx: 6144, num_predict: 1100, temperature: 0 }
      : { num_ctx: consultation || specialistWork || hasGuides ? 6144 : 4096, num_predict: specialistWork ? 700 : 384, temperature: 0.3 };
    const result = await ollamaRequest('/api/chat', { model, messages, stream: false, keep_alive: (storyboardFrame && moreFrames) || (clueRead && moreReadings) ? '20s' : 0,
      ...(storyboardFrame && { think: false }),
      options, ...(format ? { format } : {})
    }, 150_000, signal);
    return { complete: result?.done === true && result.done_reason === 'stop' && (!(prototype || storyboardFrame || clueRead) || result.model === model),
      truncated: result?.done === true && result.done_reason === 'length', message: result?.message };
  }

  return { provider: 'ollama', model, port, installedDigest, complete };
}

export function createOllamaRunner({ jobs, model, address, loadReference, clock = Date.now }) {
  return createLocalTextRunner({ jobs, backend: createOllamaBackend({ model, address }), loadReference, clock });
}
