// Adapted from OpenBot v0.1.11 (Apache-2.0), src/backend/app-server-client.ts.
// GameBrain port: one stdio child, bounded shutdown, no shell, no diagnostic payloads.
import { spawn } from 'node:child_process';
import { JsonLineDecoder } from './json-lines.mjs';

export function openCodexStdio(executable, args, { cwd, timeoutMs, env, onNotification, onFailure }) {
  const child = spawn(executable, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const decoder = new JsonLineDecoder();
  const pending = new Map();
  let nextId = 1;
  let failure;
  let protocolError;
  let closing = false;

  function fail(error) {
    if (failure) return;
    failure = error;
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(failure);
    }
    pending.clear();
    onFailure?.(error);
  }

  function write(message) {
    if (failure) throw failure;
    if (!child.stdin.writable) throw new Error('Codex App Server input is closed.');
    child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  function handle(messages) {
    for (const message of messages) {
      if ('method' in message) {
        if ('id' in message) throw new Error('Codex requested an action.');
        onNotification?.(message);
        continue;
      }
      const request = pending.get(message.id);
      if (!request) continue;
      clearTimeout(request.timer);
      pending.delete(message.id);
      if (message.error) request.reject(new Error(`Codex rejected ${request.method}.`));
      else request.resolve(message.result);
    }
  }

  function decode(read) {
    if (closing || failure) return;
    try { handle(read()); } catch {
      protocolError = new Error('The Codex App Server sent an unexpected protocol message or action request.');
      fail(protocolError);
      child.kill();
    }
  }

  const closed = new Promise(resolve => child.once('close', resolve));
  child.stdout.on('data', chunk => decode(() => decoder.push(chunk)));
  child.stdout.on('end', () => decode(() => decoder.end()));
  child.stderr.resume();
  child.stdin.on('error', () => fail(new Error('Could not write to the Codex App Server.')));
  child.on('error', () => fail(new Error('Could not launch or control the Codex executable.')));
  child.once('close', () => fail(new Error('Codex App Server stopped before replying.')));

  return {
    request(method, params) {
      if (failure) return Promise.reject(failure);
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Codex did not reply to ${method} in time.`));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer, method });
        try { write({ id, method, params }); } catch (error) { fail(error); }
      });
    },
    notify(method) { write({ method }); },
    async stop() {
      closing = true;
      fail(new Error('Codex session ended.'));
      child.stdin.end();
      const terminate = setTimeout(() => child.kill('SIGTERM'), 700);
      const kill = setTimeout(() => child.kill('SIGKILL'), 2000);
      let deadline;
      try {
        await Promise.race([closed, new Promise((_, reject) => {
          deadline = setTimeout(() => reject(new Error('The Codex App Server did not stop in time.')), 5000);
        })]);
      } finally {
        clearTimeout(terminate);
        clearTimeout(kill);
        clearTimeout(deadline);
      }
      if (protocolError) throw protocolError;
    }
  };
}
