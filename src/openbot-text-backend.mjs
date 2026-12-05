import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { runLocalCodexTurn } from './openbot-source/local-codex-turn.mjs';

const execute = promisify(execFile);

function responsesStream(model, text) {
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

export function createOpenBotTextBackend({ backend, scratchRoot,
  executable = process.env.GAMEBRAIN_CODEX ?? (process.platform === 'win32' ? 'codex.exe' : 'codex'), open }) {
  if (!['codex', 'codex.exe'].includes(executable) && !isAbsolute(executable)) {
    throw new Error('Set GAMEBRAIN_CODEX to Codex on PATH or the absolute path to the native executable.');
  }

  async function installedDigest() {
    const [, digest] = await Promise.all([
      execute(executable, ['--version'], { timeout: 5000, maxBuffer: 64 * 1024, windowsHide: true }), backend.installedDigest()
    ]);
    return digest;
  }

  return {
    provider: 'openbot-' + backend.provider,
    model: backend.model,
    installedDigest,
    async complete(request) {
      const { digest, messages } = request;
      if (await backend.installedDigest() !== digest) throw new Error('The approved model changed before the Codex turn.');
      const [system, user] = messages;
      let modelReport;
      let truncation;
      let answer;
      try {
        answer = await runLocalCodexTurn({ scratchRoot, executable, model: backend.model,
          prompt: user.content, instructions: system.content, open, turnTimeout: 160_000,
          async produceEvents(signal) {
            // Forward the task packet assembled by Studio, never the app server's tools, instructions or history.
            const completion = await backend.complete({ ...request, signal });
            const message = completion?.message;
            if (message?.role !== 'assistant' || message.tool_calls?.length || message.function_call
              || typeof message.content !== 'string' || !message.content.trim() || message.content.length > 8000) {
              throw new Error('The local model did not return a valid text handoff.');
            }
            if (completion.truncated) truncation = completion;
            if (!completion.complete) throw new Error('The local model did not finish the handoff.');
            modelReport = message.content.trim();
            return responsesStream(backend.model, modelReport);
          }
        });
      } catch (error) {
        if (truncation && await backend.installedDigest() === digest) return truncation;
        throw error;
      }
      if (answer !== modelReport || await backend.installedDigest() !== digest) {
        throw new Error('The Codex report did not match the authorized local model delivery.');
      }
      return { complete: true, message: { role: 'assistant', content: answer } };
    }
  };
}
