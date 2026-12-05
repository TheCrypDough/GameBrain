import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { localModelRequest } from '../local-model-http.mjs';

const responseEvents = new Set(['response.created', 'response.in_progress', 'response.completed', 'response.incomplete', 'response.failed',
  'response.output_item.added', 'response.output_item.done', 'response.content_part.added', 'response.content_part.done',
  'response.output_text.delta', 'response.output_text.done', 'response.refusal.delta', 'response.refusal.done',
  'response.reasoning_summary_part.added', 'response.reasoning_summary_part.done', 'response.reasoning_summary_text.delta',
  'response.reasoning_summary_text.done', 'response.reasoning_text.delta', 'response.reasoning_text.done']);
const textOutputItems = new Set(['message', 'reasoning']);

async function readRequest(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 256 * 1024) throw new Error('The local Codex request is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
}

async function verifiedEvents(response) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 512 * 1024) throw new Error('The source review response is too large.');
    chunks.push(chunk);
  }
  const events = [];
  let terminal = false;
  for (const line of Buffer.concat(chunks, bytes).toString('utf8').split(/\r?\n/u)) {
    if (!line.startsWith('data:')) continue;
    const raw = line.slice(5).trim();
    if (raw === '[DONE]') {
      events.push('data: [DONE]\n\n');
      continue;
    }
    const event = JSON.parse(raw);
    if (!responseEvents.has(event?.type) || (event.item && !textOutputItems.has(event.item.type)) ||
      (event.response?.output ?? []).some(item => !textOutputItems.has(item?.type))) {
      throw new Error('The model returned a non-text review event.');
    }
    terminal ||= ['response.completed', 'response.incomplete', 'response.failed'].includes(event.type);
    events.push(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  }
  if (!terminal) throw new Error('The model ended its review without a result.');
  return events.join('');
}

export async function openLocalModelBridge({ model, prompt, timeout, produceEvents }) {
  const token = randomBytes(24).toString('base64url');
  const active = new AbortController();
  let used = false;
  let delivered = false;
  const server = createServer({ requestTimeout: 15_000 }, async (request, response) => {
    if (request.method !== 'POST' || request.url !== '/v1/responses') return response.writeHead(404).end();
    if (request.headers.authorization !== `Bearer ${token}`) return response.writeHead(401).end();
    try {
      const client = await readRequest(request);
      const approvedText = Array.isArray(client?.input) && client.input.some(item => item?.role === 'user' &&
        Array.isArray(item.content) && item.content.some(part => part?.type === 'input_text' && part.text === prompt));
      if (used || client?.model !== model || !approvedText) return response.writeHead(409).end();
      used = true;
      const signal = AbortSignal.any([active.signal, AbortSignal.timeout(timeout)]);
      const events = await produceEvents(signal);
      delivered = true;
      response.writeHead(200, { 'Content-Type': 'text/event-stream' }).end(events);
    } catch {
      if (response.headersSent || response.destroyed) response.destroy();
      else response.writeHead(502).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: server.address().port, token,
    get delivered() { return delivered; },
    async stop() {
      active.abort();
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    }
  };
}

export function responsesStream(model, text) {
  const id = randomUUID();
  const response = { object: 'response', id: 'resp_' + id, model, created_at: Math.floor(Date.now() / 1000),
    status: 'in_progress', output: [], error: null, incomplete_details: null, usage: null };
  const item = { id: 'msg_' + id, type: 'message', role: 'assistant', status: 'in_progress', content: [] };
  const output = { output_index: 0, item_id: item.id };
  const content = { ...output, content_index: 0 };
  const part = { type: 'output_text', text, annotations: [] };
  const finished = { ...item, status: 'completed', content: [part] };
  const events = [
    { type: 'response.created', response },
    { type: 'response.output_item.added', output_index: 0, item },
    { type: 'response.content_part.added', ...content, part: { ...part, text: '' } },
    { type: 'response.output_text.delta', ...content, delta: text },
    { type: 'response.output_text.done', ...content, text },
    { type: 'response.content_part.done', ...content, part },
    { type: 'response.output_item.done', output_index: 0, item: finished },
    { type: 'response.completed', response: { ...response, status: 'completed', output: [finished] } }
  ];
  return events.map((event, sequence_number) =>
    `event: ${event.type}\ndata: ${JSON.stringify({ ...event, sequence_number })}\n\n`).join('');
}

export async function ollamaResponseEvents({ port, model, prompt, instructions, signal, format }) {
  if (format) {
    const result = await localModelRequest({ port, path: '/api/chat', label: 'Local Ollama', timeout: 110_000, signal,
      fields: { model, messages: [{ role: 'system', content: instructions }, { role: 'user', content: prompt }],
        format, stream: false, keep_alive: 0, options: { num_ctx: 8192, num_predict: 2400, temperature: 0 } } });
    const message = result?.message;
    if (result?.done !== true || result.done_reason !== 'stop' || message?.role !== 'assistant' ||
        message.tool_calls?.length || message.function_call ||
        typeof message.content !== 'string' || !message.content.trim() || message.content.length > 8000) {
      throw new Error('The local model did not complete a structured source proposal.');
    }
    return responsesStream(model, message.content.trim());
  }
  const result = await fetch(`http://127.0.0.1:${port}/v1/responses`, { method: 'POST', redirect: 'error',
    signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, instructions, input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: prompt }] }],
      stream: true, store: false, max_output_tokens: 1600 }) });
  if (result.status === 200 && result.body) return verifiedEvents(result);
  await result.body?.cancel();
  throw new Error('The local model could not provide a source review.');
}
