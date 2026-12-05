import { readFile, readdir, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

async function readOptional(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function readDescriptor(text, name) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`Invalid project descriptor: ${name}`, { cause: error });
  }
}

export async function inspectProject(directory) {
  const root = await realpath(directory);
  const entries = await readdir(root, { withFileTypes: true });
  const files = new Set(entries.filter(entry => entry.isFile()).map(entry => entry.name));
  const profiles = [];
  for (const descriptor of [...files].filter(name => name.toLowerCase().endsWith('.uproject')).sort()) {
    const metadata = readDescriptor(await readFile(join(root, descriptor), 'utf8'), descriptor);
    profiles.push({ engine: 'unreal', descriptor, versionHint: metadata?.EngineAssociation || null });
  }

  const unityDescriptor = 'ProjectSettings/ProjectVersion.txt';
  const unityVersion = await readOptional(join(root, unityDescriptor));
  if (unityVersion !== null) {
    profiles.push({ engine: 'unity', descriptor: unityDescriptor, versionHint: unityVersion.match(/^m_EditorVersion:\s*(\S+)/m)?.[1] ?? null });
  }

  if (files.has('project.godot')) {
    const config = await readFile(join(root, 'project.godot'), 'utf8');
    const features = config.match(/^config\/features[ \t]*=[^\n]+/m)?.[0] ?? '';
    profiles.push({ engine: 'godot', descriptor: 'project.godot', versionHint: features.match(/"(\d+(?:\.\d+)+)"/)?.[1] ?? null });
  }

  if (files.has('package.json')) {
    const manifest = readDescriptor(await readFile(join(root, 'package.json'), 'utf8'), 'package.json');
    const version = manifest?.dependencies?.three ?? manifest?.devDependencies?.three ?? manifest?.peerDependencies?.three;
    if (typeof version === 'string' && version.trim()) {
      profiles.push({ engine: 'three', descriptor: 'package.json', versionHint: version });
    }
  }

  return { root, profiles, portableWorkflow: true, liveEditorVerified: false };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const directory = process.argv[2];
    if (!directory) throw new Error('Provide a project directory.');
    console.log(JSON.stringify(await inspectProject(directory), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
