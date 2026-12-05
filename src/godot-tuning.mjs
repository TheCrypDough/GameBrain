import { createHash, randomUUID } from 'node:crypto';
import { open, realpath, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { required, StudioError } from './studio-fields.mjs';
import { inside, regularFile } from './studio-files.mjs';

const configFile = 'gamebrain-godot.json';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const object = value => value && typeof value === 'object' && !Array.isArray(value);

async function readObject(path, name) {
  const { handle, info } = await regularFile(path).catch(() => { throw new Error(`Add a ${name} file to the approved Godot project.`); });
  try {
    const buffer = Buffer.alloc(4097);
    const { bytesRead } = await handle.read(buffer);
    if (info.size > 4096 || bytesRead > 4096) throw new Error(`Keep ${name} within 4 KiB.`);
    const bytes = buffer.subarray(0, bytesRead);
    const value = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, ''));
    if (!object(value)) throw new Error(`${name} must contain a JSON object.`);
    return { value, bytes, hash: sha256(bytes), mode: info.mode & 0o777 };
  } finally {
    await handle.close();
  }
}

export async function readGodotSettings(workspace) {
  if (await realpath(workspace) !== workspace) throw new Error('The approved Godot workspace moved. Create a new mission in the current folder.');
  return readObject(join(workspace, configFile), configFile);
}

function tuningFields(values) {
  const entries = object(values) ? Object.entries(values) : [];
  if (!entries.length || entries.length > 16) throw new StudioError('Declare 1–16 editable tuning fields in gamebrain-godot.json.');
  return Object.fromEntries(entries.map(([name, field]) => {
    if (!/^[a-z][a-z0-9_]{0,31}$/u.test(name) || !object(field)) throw new StudioError('Use simple JSON keys for editable tuning fields.');
    const description = required(field.description, 'Tuning field description', 160);
    if (Array.isArray(field.choices) && field.choices.length > 0 && field.choices.length <= 16 && field.choices.every(Number.isSafeInteger)) {
      return [name, { type: 'integer', description, enum: field.choices }];
    }
    if (!Number.isSafeInteger(field.min) || !Number.isSafeInteger(field.max) || field.min > field.max) {
      throw new StudioError('Give every tuning field integer bounds or integer choices.');
    }
    return [name, { type: 'integer', description, minimum: field.min, maximum: field.max }];
  }));
}

function checkValues(fields, values) {
  if (!object(values) || Object.keys(values).length !== Object.keys(fields).length) throw new StudioError('Use the declared tuning fields.');
  for (const [name, rule] of Object.entries(fields)) {
    const value = values[name];
    if (!Object.hasOwn(values, name) || !Number.isSafeInteger(value)
      || (rule.enum ? !rule.enum.includes(value) : value < rule.minimum || value > rule.maximum)) {
      throw new StudioError(`Choose a permitted integer for ${name}.`);
    }
  }
}

export async function readGodotTuning(workspace) {
  const settings = await readGodotSettings(workspace);
  const declaration = settings.value.tuning;
  const file = required(declaration?.file, 'Tuning JSON path', 200);
  if (file === configFile || !file.split('/').every(part => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/u.test(part))
    || !file.endsWith('.json')) throw new StudioError('Use a separate JSON tuning file inside the approved workspace.');
  const path = join(workspace, file);
  const resolved = await realpath(path);
  if (resolved !== path || !inside(workspace, resolved)) throw new StudioError('Use a regular tuning file inside the approved workspace.');
  const fields = tuningFields(declaration.fields);
  const data = await readObject(path, 'tuning');
  checkValues(fields, data.value);
  return { ...data, file, path, fields, configHash: settings.hash };
}

export function tuningFormat(fields) {
  return { type: 'object', properties: {
    values: { type: 'object', properties: fields, required: Object.keys(fields), additionalProperties: false },
    reason: { type: 'string' }
  }, required: ['values', 'reason'], additionalProperties: false };
}

export function tuningProposal(current, output) {
  const { values, reason } = JSON.parse(output);
  checkValues(current.fields, values);
  const summary = required(reason, 'Tuning rationale', 350);
  if (Object.keys(current.fields).every(name => current.value[name] === values[name])) {
    return { status: 'completed', answer: `Keep the current tuning. ${summary}` };
  }
  return { status: 'completed', answer: summary, data: { tuning: {
    file: current.file, baseHash: current.hash, configHash: current.configHash, before: current.value, after: values
  } } };
}

async function replace(path, bytes, mode, confirm) {
  const temporary = join(dirname(path), `.gamebrain-tuning-${randomUUID()}.tmp`);
  const handle = await open(temporary, 'wx', mode);
  try {
    try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
    await confirm();
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function applyGodotTuning(workspace, proposal, verify) {
  async function confirm(hash) {
    const current = await readGodotTuning(workspace);
    if (current.file !== proposal.file || current.configHash !== proposal.configHash || current.hash !== hash) {
      throw new StudioError('The tuning file or its settings changed. Prepare a new proposal from the current project.', 409);
    }
    return current;
  }
  const current = await confirm(proposal.baseHash);
  checkValues(current.fields, proposal.after);
  const updated = Buffer.from(`${JSON.stringify(Object.fromEntries(Object.keys(current.value).map(name => [name, proposal.after[name]])), null, 2)}\n`);
  const updatedHash = sha256(updated);
  await replace(current.path, updated, current.mode, () => confirm(proposal.baseHash));
  let result;
  try {
    result = await verify();
  } catch (error) {
    const detail = String(error.stderr?.trim() || error.message).slice(0, 2000);
    try { await replace(current.path, current.bytes, current.mode, () => confirm(updatedHash)); } catch {
      throw new Error(`The Godot smoke test failed and automatic restoration could not complete. Review ${current.file}.\n${detail}`);
    }
    throw new Error(`The Godot smoke test failed. Studio restored the original tuning.\n${detail}`);
  }
  await confirm(updatedHash);
  return result;
}
