import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { promisify } from 'node:util';
import { readSelected, sourceDigest, sourceReviewLimits } from './source-files.mjs';
import { StudioError, required } from './studio-fields.mjs';
import { replaceProjectFile } from './studio-files.mjs';

const execute = promisify(execFile);
const scriptExtensions = new Set(['.mjs', '.js', '.cjs']);
const maxSnippet = 2000;
const maxDescription = 450;
const hash = /^[a-f0-9]{64}$/u;

export const sourceChangeFormat = {
  type: 'object', additionalProperties: false, required: ['summary', 'before', 'after', 'check'],
  properties: {
    summary: { type: 'string', minLength: 1, maxLength: maxDescription },
    before: { type: 'string', maxLength: maxSnippet },
    after: { type: 'string', maxLength: maxSnippet },
    check: { type: 'string', minLength: 1, maxLength: maxDescription }
  }
};

function replaceOnce(source, { before, after }) {
  const index = source.indexOf(before);
  if (index < 0 || source.indexOf(before, index + 1) !== -1) {
    throw new Error('The proposed original text must match exactly once in the reviewed file.');
  }
  const changed = source.slice(0, index) + after + source.slice(index + before.length);
  const bytes = Buffer.from(changed, 'utf8');
  if (!bytes.length || bytes.length > sourceReviewLimits.bytes) throw new Error('The proposed file must fit within 12 KiB of UTF-8 text.');
  return { bytes, line: source.slice(0, index).split('\n').length };
}

function validReplacement({ before, after }) {
  return typeof before === 'string' && Boolean(before.trim()) && before.length <= maxSnippet && before.isWellFormed() && !before.includes('\0') &&
    typeof after === 'string' && after.length <= maxSnippet && after.isWellFormed() && !after.includes('\0') && before !== after;
}

function jsonTokens(text) {
  const tokens = [];
  let end = 0;
  for (const token of text.matchAll(/"(?:\\.|[^"\\])*"|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\]:,]/gu)) {
    if (text.slice(end, token.index).trim()) return null;
    tokens.push(token);
    end = token.index + token[0].length;
  }
  return text.slice(end).trim() ? null : tokens;
}

function jsonValueReplacement(source, { before, after }) {
  const original = jsonTokens(source);
  const fromTokens = jsonTokens(before);
  const toTokens = jsonTokens(after);
  if (!original || !fromTokens?.length || fromTokens.length !== toTokens?.length) return null;
  const changes = fromTokens.flatMap((token, index) => token[0] === toTokens[index][0] ? [] : [index]);
  if (changes.length !== 1) return null;
  const [index] = changes;
  const matches = original.flatMap((_, offset) =>
    fromTokens.every((item, step) => original[offset + step]?.[0] === item[0]) ? [offset] : []);
  if (matches.length !== 1) return null;
  const tokenIndex = matches[0] + index;
  const from = original[tokenIndex];
  const to = toTokens[index];
  if (original[tokenIndex + 1]?.[0] === ':') return null;
  if (/^[{}\[\]:,]$/u.test(from[0]) || /^[{}\[\]:,]$/u.test(to[0])) return null;
  const start = from.index === 0 ? 0 : source.lastIndexOf('\n', from.index - 1) + 1;
  const newline = source.indexOf('\n', from.index);
  const end = newline === -1 ? source.length : newline;
  const replacement = source.slice(start, from.index) + to[0] + source.slice(from.index + from[0].length, end);
  try {
    JSON.parse((source.slice(0, start) + replacement + source.slice(end)).replace(/^\uFEFF/u, ''));
    return { before: source.slice(start, end), after: replacement };
  } catch {
    return null;
  }
}

export function sourceChangeProposal(selected, answer) {
  let proposal;
  try {
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/iu.exec(answer.trim());
    proposal = JSON.parse(fenced ? fenced[1] : answer);
  } catch {
    throw new Error('The specialist did not return a source change Studio could review.');
  }
  const summary = required(proposal?.summary, 'Change summary', maxDescription);
  const check = required(proposal?.check, 'Suggested check', maxDescription);
  if (proposal.before === '' && proposal.after === '') return { status: 'completed', answer: `${summary}\n\nSuggested check: ${check}` };
  const usesCrlf = selected.source.includes('\r\n') && !/(?<!\r)\n/u.test(selected.source);
  const lineEndings = value => usesCrlf && typeof value === 'string' ? value.replace(/\r?\n/gu, '\r\n') : value;
  let replacement = { before: lineEndings(proposal.before), after: lineEndings(proposal.after) };
  if (!validReplacement(replacement)) throw new Error('The specialist did not return one bounded text replacement.');
  if (extname(selected.file.path).toLowerCase() === '.json' && !selected.source.includes(replacement.before)) {
    replacement = jsonValueReplacement(selected.source, replacement) ?? replacement;
    if (!validReplacement(replacement)) throw new Error('The specialist did not return one bounded text replacement.');
  }
  const { bytes, line } = replaceOnce(selected.source, replacement);
  return { status: 'completed', answer: `${summary}\n\nSuggested check: ${check}`, data: { sourceChange: {
    file: selected.file, ...replacement, line, resultHash: sourceDigest(bytes), resultBytes: bytes.length, summary, check
  } } };
}

export function validateSourceChange(change) {
  if (!change?.file || typeof change.file.path !== 'string' || !hash.test(change.file.sha256) || !hash.test(change.resultHash) ||
    !Number.isSafeInteger(change.file.bytes) || !Number.isSafeInteger(change.resultBytes) || !validReplacement(change)) {
    throw new StudioError('Draft an edit from a completed source change proposal.', 409);
  }
}

function candidateVerifier(extension) {
  if (scriptExtensions.has(extension)) {
    return async path => {
      try {
        await execute(process.execPath, ['--check', path], { env: { ...process.env, NODE_OPTIONS: '' }, timeout: 5000,
          maxBuffer: 64 * 1024, windowsHide: true });
      } catch {
        throw new Error('The proposed JavaScript did not pass the syntax check. Studio kept the original file.');
      }
      return 'JavaScript syntax passed.';
    };
  }
  if (extension === '.json') return async path => {
    try { JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/u, '')); } catch {
      throw new Error('The proposed JSON did not parse. Studio kept the original file.');
    }
    return 'JSON syntax passed.';
  };
}

export async function applySourceChange(workspace, change) {
  validateSourceChange(change);
  const load = async () => (await readSelected(workspace, [change.file.path], true))[0];
  const current = await load();
  const verifier = candidateVerifier(extname(change.file.path).toLowerCase());
  if (current.file.sha256 === change.resultHash && current.file.bytes === change.resultBytes) {
    const syntax = await verifier?.(current.actual);
    return { status: 'completed', answer: `${change.file.path} already matches the approved result. SHA-256 ${change.resultHash}.`,
      data: { sourceApplied: { file: current.file, syntax: syntax ?? null } } };
  }
  function unchanged(candidate) {
    if (candidate.actual !== current.actual || candidate.file.sha256 !== change.file.sha256 || candidate.file.bytes !== change.file.bytes) {
      throw new Error('The source file changed after the proposal. Draft a new source review from the current version.');
    }
  }
  unchanged(current);
  const { bytes } = replaceOnce(current.source, change);
  if (bytes.length !== change.resultBytes || sourceDigest(bytes) !== change.resultHash) {
    throw new Error('The replacement differs from the approved result.');
  }
  const checks = await replaceProjectFile(current.actual, bytes, current.mode, async () => unchanged(await load()), verifier);
  const saved = await load();
  if (saved.file.sha256 !== change.resultHash || saved.file.bytes !== change.resultBytes) {
    throw new Error('The saved file differs from the approved result. Inspect the current workspace version.');
  }
  return { status: 'completed', answer: `Applied the approved replacement to ${change.file.path}. ${checks ?? 'Saved bytes verified.'}\n` +
    `SHA-256 ${saved.file.sha256}.\nSuggested playtest: ${change.check}`,
    data: { sourceApplied: { file: saved.file, syntax: checks ?? null } } };
}
