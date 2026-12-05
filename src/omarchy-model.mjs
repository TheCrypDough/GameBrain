import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { localModelPort, localModelRequest } from './local-model-http.mjs';
import { readChunks, regularFile } from './studio-files.mjs';

async function ownerFile(path, limit, secret = false) {
  const { handle, info } = await regularFile(path);
  try {
    const forbiddenMode = secret ? 0o077 : 0o022;
    if (info.size < 1 || info.size > limit || (process.getuid && info.uid !== process.getuid()) ||
      (process.platform !== 'win32' && (info.mode & forbiddenMode))) throw new Error('Unexpected model file permissions or size.');
    const chunks = [];
    for await (const chunk of readChunks(handle, 0, info.size - 1)) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    await handle.close();
  }
}

export function createOmarchyModel({ model, home = homedir() }) {
  if (typeof model !== 'string' || model.length > 128 || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/u.test(model)) {
    throw new Error('Set GAMEBRAIN_OMARCHY_MODEL to the ID of an installed local Omarchy text recipe.');
  }
  const state = join(home, '.local', 'state', 'omarchy', 'agent-local');
  const label = 'The Omarchy local model';

  async function connection() {
    let entry, manifest, key;
    try {
      const [status, setup, token] = await Promise.all([
        ownerFile(join(state, 'status.json'), 1024 * 1024),
        ownerFile(join(state, 'models', `${model}.json`), 1024 * 1024),
        ownerFile(join(home, '.config', 'omarchy', 'agent-local', 'key'), 256, true)
      ]);
      const models = JSON.parse(status)?.models;
      entry = models && Object.hasOwn(models, model) ? models[model] : null;
      manifest = JSON.parse(setup);
      key = token.trim();
    } catch {
      throw new Error('Could not read the Omarchy model status, installation manifest or private API key.');
    }
    const port = localModelPort(entry?.endpoint, '/v1');
    if (entry?.recipe !== model || entry.kind !== 'text' || entry.unit !== 'active' || entry.port !== port ||
      !port || entry.updating || manifest?.schema !== 1 || manifest.recipe_id !== model || manifest.pair ||
      manifest.runtime_id !== entry.runtime || (manifest.runtime?.api ?? 'openai') !== 'openai' ||
      entry.image !== manifest.image || !/@sha256:[a-f0-9]{64}$/u.test(manifest.image) ||
      !/^[a-f0-9]{16}$/u.test(manifest.fileset) || !Array.isArray(manifest.files) || !manifest.files.length ||
      !/^[A-Za-z0-9_-]{32,128}$/u.test(key)) {
      throw new Error('Start the configured, locally installed Omarchy text model and wait for it to become ready.');
    }
    const digest = createHash('sha256').update(JSON.stringify([port, manifest.runtime_id, manifest.image,
      manifest.fileset, manifest.files, manifest.variant, manifest.recipe, manifest.runtime])).digest('hex');
    return { port, key, label, digest };
  }

  return {
    provider: 'omarchy', model,
    async installedDigest() {
      const endpoint = await connection();
      const listed = await localModelRequest({ ...endpoint, path: '/v1/models', timeout: 3500 });
      if (!Array.isArray(listed?.data) || !listed.data.some(item => item?.id === model)) {
        throw new Error('The running Omarchy service does not list the configured text recipe.');
      }
      return endpoint.digest;
    },
    async complete({ digest, messages, structured, specialistWork, format, dialogue, prototype, signal }) {
      const endpoint = await connection();
      if (endpoint.digest !== digest) throw new Error('The approved local model or assignment changed. Draft a new mission with the current specialist.');
      const result = await localModelRequest({ ...endpoint, path: '/v1/chat/completions', timeout: 150_000, signal, fields: {
        model, messages, stream: false, max_tokens: prototype ? 3600 : dialogue ? 130 : structured ? 1100 : specialistWork ? 700 : 384,
        temperature: dialogue ? 0.2 : structured ? 0 : 0.3,
        ...(format ? { response_format: { type: 'json_schema', json_schema: { name: 'gamebrain_handoff', schema: format } } } : {})
      } });
      if ((await connection()).digest !== digest) throw new Error('The Omarchy model changed during the task. Draft a new mission with the current specialist.');
      const choice = result?.choices?.[0];
      return { complete: result?.model === model && choice?.finish_reason === 'stop',
        truncated: result?.model === model && choice?.finish_reason === 'length', message: choice?.message };
    }
  };
}
