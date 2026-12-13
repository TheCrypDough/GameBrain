import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { promisify } from 'node:util';
import { readSelected, sourceDigest, sourceReviewLimits } from './source-files.mjs';
import { StudioError, required } from './studio-fields.mjs';
import { prepareProjectFile, replaceProjectFile } from './studio-files.mjs';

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

export class EmptySourceResult extends Error {}

function replaceOnce(source, { before, after }, byteLimit = sourceReviewLimits.bytes) {
  const index = source.indexOf(before);
  if (index < 0 || source.indexOf(before, index + 1) !== -1) {
    throw new Error('The proposed original text must match exactly once in the reviewed file.');
  }
  const changed = source.slice(0, index) + after + source.slice(index + before.length);
  const bytes = Buffer.from(changed, 'utf8');
  if (!bytes.length) throw new EmptySourceResult('The proposed change would leave an empty source file.');
  if (bytes.length > byteLimit) throw new Error(`The proposed file must fit within ${byteLimit / 1024} KiB of UTF-8 text.`);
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

export function sourceChangeProposal(selected, answer, byteLimit = sourceReviewLimits.bytes) {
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
  const { bytes, line } = replaceOnce(selected.source, replacement, byteLimit);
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

function originalBytes(source, change) {
  if (!Number.isSafeInteger(change.line) || change.line < 1 || change.line > sourceReviewLimits.bytes) {
    throw new Error('The approved change has no valid source line.');
  }
  let start = 0;
  for (let line = 1; line < change.line; line++) {
    const newline = source.indexOf('\n', start);
    if (newline < 0) throw new Error('The original source line is unavailable.');
    start = newline + 1;
  }
  const nextLine = source.indexOf('\n', start);
  const end = nextLine < 0 ? source.length : nextLine;
  for (let offset = source.indexOf(change.after, start); offset >= 0 && offset <= end; offset = source.indexOf(change.after, offset + 1)) {
    const candidate = Buffer.from(source.slice(0, offset) + change.before + source.slice(offset + change.after.length), 'utf8');
    if (candidate.length === change.file.bytes && sourceDigest(candidate) === change.file.sha256) return candidate;
    if (offset === end) break;
  }
  throw new Error('Studio could not reconstruct the exact original file from the approved change.');
}

async function writeSourceVersion(workspace, change, restore) {
  validateSourceChange(change);
  const load = async () => (await readSelected(workspace, [change.file.path], true))[0];
  const current = await load();
  const result = { sha256: change.resultHash, bytes: change.resultBytes };
  const expected = restore ? result : change.file;
  const target = restore ? change.file : result;
  const verifier = restore ? undefined : candidateVerifier(extname(change.file.path).toLowerCase());
  const matches = (file, version) => file.sha256 === version.sha256 && file.bytes === version.bytes;
  if (matches(current.file, target)) {
    const syntax = await verifier?.(current.actual);
    return { status: 'completed', answer: `${change.file.path} already matches the ${restore ? 'original file' : 'approved result'}. SHA-256 ${target.sha256}.`,
      data: { sourceApplied: { file: current.file, syntax: syntax ?? null } } };
  }
  function unchanged(candidate) {
    if (candidate.actual !== current.actual || !matches(candidate.file, expected)) {
      throw new Error(restore ? 'The working file differs from the applied edit. Review the current source before undoing it.'
        : 'The source file changed after the proposal. Draft a new source review from the current version.');
    }
  }
  unchanged(current);
  const bytes = restore ? originalBytes(current.source, change) : replaceOnce(current.source, change).bytes;
  if (!matches({ bytes: bytes.length, sha256: sourceDigest(bytes) }, target)) throw new Error('The replacement differs from the approved result.');
  const checks = await replaceProjectFile(current.actual, bytes, current.mode, async () => unchanged(await load()), verifier);
  const saved = await load();
  if (!matches(saved.file, target)) throw new Error('The saved file differs from the approved version. Inspect the current workspace version.');
  const answer = restore ? `Restored the original bytes of ${change.file.path}. SHA-256 ${saved.file.sha256}.`
    : `Applied the approved replacement to ${change.file.path}. ${checks ?? 'Saved bytes verified.'}\n` +
      `SHA-256 ${saved.file.sha256}.\nSuggested playtest: ${change.check}`;
  return { status: 'completed', answer,
    data: { sourceApplied: { file: saved.file, syntax: checks ?? null } } };
}

export function matchesResult(file, change) {
  return file?.path === change.file.path && file.sha256 === change.resultHash && file.bytes === change.resultBytes;
}

// Prepare and check every replacement before the first rename. A later conflict
// can only roll back a file that still matches the bytes this run wrote.
async function writeTeamVersions(workspace, changes, restore) {
  changes.forEach(validateSourceChange);
  const paths = changes.map(change => change.file.path);
  const load = () => readSelected(workspace, paths, true, true);
  const initial = await load();
  const entries = changes.map((change, i) => {
    const original = change.file;
    const result = { path: original.path, sha256: change.resultHash, bytes: change.resultBytes };
    const current = initial[i];
    const target = restore ? original : result;
    const expected = restore ? result : original;
    const verifier = restore ? undefined : candidateVerifier(extname(original.path).toLowerCase());
    return { current, target, expected, verifier, change };
  });
  const matches = (file, version) => file.sha256 === version.sha256 && file.bytes === version.bytes;
  const complete = selected => selected.every(({ file }, i) => matches(file, entries[i].target));
  const pending = [];
  const written = [];
  async function confirm(entry, version) {
    const [item] = await readSelected(workspace, [version.path], true, true);
    if (item.actual !== entry.current.actual || !matches(item.file, version)) {
      throw new Error('Source changed at ' + version.path + '. Inspect the project before retrying.');
    }
  }
  try {
    if (complete(initial)) {
      for (const entry of entries) await entry.verifier?.(entry.current.actual);
    } else {
      if (entries.some(({ current, expected }) => !matches(current.file, expected))) {
        throw new Error('The project no longer matches the entire team edit. Check all selected files before retrying.');
      }
      for (const { current, target, verifier, change } of entries) {
        const bytes = restore ? originalBytes(current.source, change) : replaceOnce(current.source, change).bytes;
        if (!matches({ sha256: sourceDigest(bytes), bytes: bytes.length }, target)) throw new Error('Team replacement differs from the approved result.');
        pending.push(await prepareProjectFile(current.actual, bytes, current.mode, verifier));
      }
      for (const [i, entry] of entries.entries()) {
        await confirm(entry, entry.expected);
        await pending[i].commit();
        written.push(entry);
      }
    }
    const saved = await load();
    if (!complete(saved)) throw new Error('The saved team files differ from the approved result.');
    const files = saved.map(({ file }) => file);
    return { status: 'completed', answer: (restore ? 'Verified original files' : 'Verified team edits') + '\n' +
      files.map(file => file.path + ' · SHA-256 ' + file.sha256).join('\n'), data: { sourceApplied: { files } } };
  } catch (error) {
    const unresolved = [];
    for (const entry of written.reverse()) {
      const { actual, source, mode } = entry.current;
      try {
        await replaceProjectFile(actual, Buffer.from(source), mode, () => confirm(entry, entry.target));
        await confirm(entry, entry.expected);
      } catch { unresolved.push(entry.target.path); }
    }
    if (unresolved.length) throw new Error('Team edit stopped. Check these files before recovery: ' + unresolved.join(', '));
    throw error;
  } finally {
    await Promise.all(pending.map(file => file.discard()));
  }
}

const writeProposal = (workspace, change, restore) => change?.changes
  ? writeTeamVersions(workspace, change.changes, restore) : writeSourceVersion(workspace, change, restore);
export const applySourceChange = (workspace, change) => writeProposal(workspace, change, false);
export const restoreSourceChange = (workspace, change) => writeProposal(workspace, change, true);
