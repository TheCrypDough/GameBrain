import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { runLocalCodexTurn, TurnCleanupError } from './openbot-source/local-codex-turn.mjs';
import { responsesStream } from './openbot-source/local-model-bridge.mjs';

const execute = promisify(execFile);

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
        if (error instanceof TurnCleanupError) throw error;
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
