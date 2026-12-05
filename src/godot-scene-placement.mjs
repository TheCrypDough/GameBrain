import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { inside, regularFile, replaceProjectFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';

const runFile = promisify(execFile);
const sceneCheck = fileURLToPath(new URL('./godot-scene-check.gd', import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const sizeLimit = 1024 * 1024;
const numberLiteral = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu;
const syntax = {
  2: { key: 'position', vector: 'Vector2', defaults: [0, 0] },
  3: { key: 'transform', vector: 'Transform3D', defaults: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] }
};

function numbers(text) {
  const values = text.split(',').map(part => part.trim());
  if (!values.every(value => numberLiteral.test(value) && Number.isFinite(Number(value)))) return null;
  return values;
}

function positionInput(text) {
  const values = numbers(required(text, 'New local position', 80));
  if (!values || !syntax[values.length] || values.some(value => Math.abs(Number(value)) > 1_000_000)) {
    throw new StudioError('Enter two or three coordinates between −1,000,000 and 1,000,000, separated by commas.');
  }
  return values.map(Number);
}

async function readScene(workspace, file) {
  if (!file.endsWith('.tscn') || !file.split('/').every(part => /^[a-zA-Z0-9_ -][a-zA-Z0-9_ .-]*$/u.test(part)
      && !/[. ]$/u.test(part))) {
    throw new StudioError('Enter a project-relative .tscn path with forward slashes.');
  }
  const path = join(workspace, file);
  if (!inside(workspace, path) || await realpath(workspace).catch(() => null) !== workspace
    || await realpath(path).catch(() => null) !== path) {
    throw new StudioError('Select a regular scene file inside the approved project.', 409);
  }
  const { handle, info } = await regularFile(path).catch(() => {
    throw new StudioError('Select a regular scene file inside the approved project.', 409);
  });
  try {
    if (info.size > sizeLimit) throw new StudioError('Choose a text scene no larger than 1 MiB.');
    const buffer = Buffer.alloc(info.size + 1);
    const { bytesRead } = await handle.read(buffer);
    if (bytesRead !== info.size) throw new StudioError('The scene changed while reading. Open it again.', 409);
    const bytes = buffer.subarray(0, bytesRead);
    const text = bytes.toString('utf8');
    if (!Buffer.from(text).equals(bytes) || !/^\uFEFF?\[gd_scene\b/u.test(text)) {
      throw new StudioError('Select a UTF-8 Godot text scene.');
    }
    return { path, bytes, text, hash: sha256(bytes), mode: info.mode & 0o777 };
  } finally {
    await handle.close();
  }
}

function sectionForNode(text, node) {
  const sections = [...text.matchAll(/^\[([a-z_]+)(?: ([^\r\n]*))?\](?=\r?$)/gmu)];
  const matches = [];
  for (const [index, section] of sections.entries()) {
    const [, kind, attributes = ''] = section;
    if (kind !== 'node') continue;
    const name = /(?:^| )name="([^"]+)"/u.exec(attributes)?.[1];
    const parent = /(?:^| )parent="([^"]+)"/u.exec(attributes)?.[1];
    if (!name || (parent === undefined ? '.' : parent === '.' ? name : parent + '/' + name) !== node) continue;
    if (!/(?:^| )type="\w+"/u.test(attributes) || /(?:^| )instance(?:_placeholder)?=/u.test(attributes)) {
      throw new StudioError('Choose a node defined in this scene. Edit instanced nodes in their own scene.');
    }
    const headerEnd = section.index + section[0].length;
    const newline = text.startsWith('\r\n', headerEnd) ? '\r\n' : '\n';
    const start = headerEnd + (text.length === headerEnd ? 0 : newline.length);
    matches.push({ start, headerEnd, newline, end: sections[index + 1]?.index ?? text.length });
  }
  if (matches.length !== 1) throw new StudioError('Choose one unambiguous node path in the selected scene.');
  return matches[0];
}

function patchPosition(text, node, after) {
  const { key, vector, defaults } = syntax[after.length];
  const section = sectionForNode(text, node);
  const body = text.slice(section.start, section.end);
  const saved = [...body.matchAll(new RegExp('^[ \\t]*' + key + '[ \\t]*=[^\\r\\n]*(?=\\r?$)', 'gmu'))];
  if (saved.length > 1) throw new StudioError('The node has more than one saved position record.');
  const entry = saved[0];
  const pattern = new RegExp('^([ \\t]*' + key + '[ \\t]*=[ \\t]*' + vector + '\\()([^)]*)(\\)[ \\t]*)$', 'u');
  const original = entry && pattern.exec(entry[0]);
  const values = original ? numbers(original[2]) : defaults.map(String);
  if ((entry && !original) || !values || values.length !== defaults.length) {
    throw new StudioError('The saved node coordinates use an unsupported text format.');
  }
  const before = values.slice(-after.length).map(Number);
  if (before.every((value, index) => Math.fround(value) === Math.fround(after[index]))) {
    throw new StudioError('Enter a different local position for the node.');
  }
  const next = [...values.slice(0, -after.length), ...after].join(', ');
  if (entry) {
    const offset = section.start + entry.index;
    return { before, updated: text.slice(0, offset) + original[1] + next + original[3] + text.slice(offset + entry[0].length) };
  }
  const positionLine = key + ' = ' + vector + '(' + next + ')' + section.newline;
  const prefix = text.slice(0, section.start) + (section.start === section.headerEnd ? section.newline : '');
  return { before, updated: prefix + positionLine + text.slice(section.start) };
}

export async function draftGodotScenePlacement(workspace, fields) {
  const file = required(fields.scene, 'Godot scene path', 240);
  const node = required(fields.node, 'Scene node path', 240);
  if (node !== '.' && !node.split('/').every(part => /^[\p{L}\p{N}_-][\p{L}\p{N}_ -]*$/u.test(part))) {
    throw new StudioError('Enter a scene-relative node path, such as Props/Beacon, or . for the scene root.');
  }
  const after = positionInput(fields.position);
  const scene = await readScene(workspace, file);
  const { before } = patchPosition(scene.text, node, after);
  return { file, node, baseHash: scene.hash, before, after };
}

async function verifyScene(executable, workspace, path, node, position) {
  const resource = 'res://' + relative(workspace, path).split(sep).join('/');
  const args = ['--headless', '--path', workspace, '--script', sceneCheck, '--', resource, node, JSON.stringify(position)];
  const { stdout, stderr } = await runFile(executable, args, { timeout: 60_000, maxBuffer: 1024 * 1024, windowsHide: true });
  if (!stdout.split(/\r?\n/u).includes('GameBrain verified the saved local position.')
      || /^(?:SCRIPT ERROR|ERROR):/mu.test(stdout + '\n' + stderr)) {
    throw new Error('Godot could not verify the saved node position.\n' + (stderr.trim() || stdout.trim()).slice(0, 2000));
  }
}

export async function applyGodotScenePlacement(workspace, edit, { executable, smokeTest }) {
  async function confirm(hash) {
    const scene = await readScene(workspace, edit.file);
    if (scene.hash !== hash) throw new StudioError('The scene changed after review. Draft a new placement from the current scene.', 409);
    return scene;
  }
  const scene = await confirm(edit.baseHash);
  const { updated, before } = patchPosition(scene.text, edit.node, edit.after);
  const bytes = Buffer.from(updated);
  const updatedHash = sha256(bytes);
  await verifyScene(executable, workspace, scene.path, edit.node, before);
  await replaceProjectFile(scene.path, bytes, scene.mode, () => confirm(edit.baseHash),
    stage => verifyScene(executable, workspace, stage, edit.node, edit.after));
  let smoke;
  try {
    smoke = await smokeTest();
    await verifyScene(executable, workspace, scene.path, edit.node, edit.after);
  } catch (error) {
    const detail = String(error.stderr?.trim() || error.message).slice(0, 2000);
    try {
      await replaceProjectFile(scene.path, scene.bytes, scene.mode, () => confirm(updatedHash));
    } catch {
      throw new Error('Scene verification failed and automatic restoration could not complete. Review ' + edit.file + '.\n' + detail);
    }
    throw new Error('Scene verification failed. Studio restored the original scene bytes.\n' + detail);
  }
  await confirm(updatedHash);
  return { ...smoke, updatedHash };
}
