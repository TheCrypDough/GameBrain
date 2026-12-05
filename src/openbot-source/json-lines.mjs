// Adapted from OpenBot v0.1.11 (Apache-2.0), src/backend/jsonl.ts.
// GameBrain port: JavaScript, bounded lines, and JSON-RPC envelope validation.
import { StringDecoder } from 'node:string_decoder';

const maxLine = 4 * 1024 * 1024;

function parseMessage(line) {
  if (line.length > maxLine) throw new Error('Agent protocol line is too large.');
  const value = JSON.parse(line);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid agent protocol message.');
  if (typeof value.method === 'string') return value;
  if ((typeof value.id === 'number' || typeof value.id === 'string') && ('result' in value || 'error' in value)) return value;
  throw new Error('Invalid agent protocol envelope.');
}

export class JsonLineDecoder {
  #decoder = new StringDecoder('utf8');
  #buffer = '';

  push(chunk) {
    this.#buffer += this.#decoder.write(chunk);
    return this.#drainLines();
  }

  end() {
    this.#buffer += this.#decoder.end();
    const messages = this.#drainLines();
    const trailing = this.#buffer.trim();
    this.#buffer = '';
    if (trailing) messages.push(parseMessage(trailing));
    return messages;
  }

  #drainLines() {
    const messages = [];
    let newline = this.#buffer.indexOf('\n');
    while (newline >= 0) {
      if (newline > maxLine) throw new Error('Agent protocol line is too large.');
      const line = this.#buffer.slice(0, newline).trim();
      this.#buffer = this.#buffer.slice(newline + 1);
      if (line) messages.push(parseMessage(line));
      newline = this.#buffer.indexOf('\n');
    }
    if (this.#buffer.length > maxLine) throw new Error('Agent protocol line is too large.');
    return messages;
  }
}
