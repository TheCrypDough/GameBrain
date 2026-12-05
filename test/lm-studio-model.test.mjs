import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { readTrialModels } from '../src/model-trial.mjs';

test('LM Studio uses only a loaded text instance and invalidates a changed model or context', async t => {
  const model = 'gamebrain-local-review';
  let context = 8192;
  let responseModel = model;
  let loaded = true;
  let reloadWhileResponding = false;
  const requests = [];
  const server = createServer(async (req, res) => {
    if (req.headers.authorization !== 'Bearer test-lm-token') return res.writeHead(401).end();
    if (req.url === '/api/v1/models') return res.end(JSON.stringify({ models: [{
      type: 'llm', key: 'fixture/qwen', format: 'gguf', size_bytes: 32,
      loaded_instances: loaded ? [{ id: model, config: { context_length: context } }] : []
    }] }));
    if (req.url !== '/v1/chat/completions') return res.writeHead(404).end();
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (reloadWhileResponding) context += 1;
    res.end(JSON.stringify({ model: responseModel, choices: [{ finish_reason: 'stop',
      message: { role: 'assistant', content: '{"observation":"Cue is visible."}' } }] }));
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const address = `http://127.0.0.1:${server.address().port}`;
  const key = 'test-lm-token';
  const backend = createLmStudioModel({ model, address, key });
  assert.throws(() => createLmStudioModel({ model, address: 'http://host.example:1234' }), /127\.0\.0\.1/u);
  assert.throws(() => createLmStudioModel({ model, address, key: 'token\r\nother' }), /token/u);
  assert.equal(readTrialModels(JSON.stringify({ baseline: { provider: 'ollama', model: 'qwen:7b' },
    variant: { provider: 'lm-studio', model } }), undefined, { address, key }).get('variant').provider, 'lm-studio');
  await assert.rejects(createLmStudioModel({ model, address }).installedDigest(), /HTTP 401/u);
  const digest = await backend.installedDigest();
  const fields = { digest, structured: true, messages: [{ role: 'user', content: 'Check the cue.' }], format: { type: 'object' } };
  assert.equal((await backend.complete(fields)).complete, true);
  assert.equal(requests[0].response_format.json_schema.schema.type, 'object');
  assert.equal(requests[0].model, model);
  assert.equal(requests[0].tools, undefined);
  assert.ok(!JSON.stringify(requests[0]).includes(key));
  responseModel = 'wrong-model';
  assert.equal((await backend.complete(fields)).complete, false);
  responseModel = model;
  reloadWhileResponding = true;
  await assert.rejects(backend.complete(fields), /changed during/u);
  const sent = requests.length;
  await assert.rejects(backend.complete(fields), /changed before/u);
  assert.equal(requests.length, sent);
  loaded = false;
  await assert.rejects(backend.installedDigest(), /exact instance identifier/u);
});
