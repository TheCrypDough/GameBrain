import { createHash } from 'node:crypto';
import { chmod, lstat, mkdir, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { createPrivateStreamer, saveSnapshot } from './private-media.mjs';
import { inside, readChunks, regularFile, replaceProjectFile } from './studio-files.mjs';

export const recoveryRecord = 'studio-recovery.json';
const database = 'studio.sqlite';
const manifestFile = 'gamebrain-backup.json';
const format = 'gamebrain-studio-v1';
const assetFolders = new Set([
  'android-apks', 'android-bundles', 'editor-tests', 'godot-builds', 'library', 'portable-packages',
  'review-media', 'web-builds', 'workbench'
]);

async function directory(path) {
  const root = await realpath(path);
  if (!(await lstat(root)).isDirectory()) throw new Error('Select a directory.');
  return root;
}

async function withNewDirectory(source, path, operation) {
  const absolute = resolve(path);
  const parent = await directory(dirname(absolute));
  const target = join(parent, basename(absolute));
  if (target === source || inside(source, target) || inside(target, source)) {
    throw new Error('Choose a destination outside the source directory.');
  }
  await mkdir(target, { mode: 0o700 });
  const identity = await lstat(target);
  try {
    return await operation(target);
  } catch (error) {
    const current = await lstat(target).catch(failure => {
      if (failure.code !== 'ENOENT') throw failure;
      return null;
    });
    if (current?.isDirectory() && current.ino === identity.ino && current.dev === identity.dev &&
        await realpath(target) === target) {
      await rm(target, { recursive: true });
    }
    throw error;
  }
}

async function visitAssets(root, visit, strict = false) {
  async function walk(parts) {
    const path = join(root, ...parts);
    const info = await lstat(path);
    if (info.isDirectory()) {
      for (const name of (await readdir(path)).sort()) await walk([...parts, name]);
    } else if (parts.length > 1 && info.isFile()) {
      await visit(parts);
    } else {
      throw new Error(`Expected a managed file or directory at ${parts.join('/')}.`);
    }
  }
  for (const name of (await readdir(root)).sort()) {
    if (assetFolders.has(name)) await walk([name]);
    else if (strict && name !== database) throw new Error(`Unexpected entry in the backup: ${name}.`);
  }
}

function databaseSchema(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const { user_version: schema } = db.prepare('PRAGMA user_version').get();
    const { quick_check: result } = db.prepare('PRAGMA quick_check(1)').get();
    if (result !== 'ok' || schema < 1 ||
        !db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'project'").get()) {
      throw new Error('The backup must contain a consistent GameBrain Studio database.');
    }
    return schema;
  } finally {
    db.close();
  }
}

async function copyFile(source, target, parts) {
  const { handle, info } = await regularFile(join(source, ...parts));
  try {
    const output = join(target, ...parts);
    await mkdir(dirname(output), { mode: 0o700, recursive: true });
    return { path: parts.join('/'), executable: process.platform !== 'win32' && Boolean(info.mode & 0o100),
      ...await saveSnapshot(handle, info, output) };
  } finally {
    await handle.close();
  }
}

async function readManifest(root) {
  const { handle } = await regularFile(join(root, manifestFile));
  let manifest;
  try {
    manifest = JSON.parse(await handle.readFile('utf8'));
  } finally {
    await handle.close();
  }
  if (manifest?.format !== format || !Number.isFinite(Date.parse(manifest.capturedAt)) ||
      !Number.isSafeInteger(manifest.schema) || manifest.schema < 1 || !Array.isArray(manifest.files)) {
    throw new Error('Invalid GameBrain backup manifest.');
  }
  const files = new Map();
  for (const entry of manifest.files) {
    if (typeof entry?.path !== 'string' || files.has(entry.path) || !Number.isSafeInteger(entry.size) ||
        entry.size < 0 || typeof entry.executable !== 'boolean' ||
        typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(entry.sha256)) {
      throw new Error('Invalid file entry in the GameBrain backup manifest.');
    }
    files.set(entry.path, entry);
  }
  return { manifest, files };
}

async function checkBackup(root, target) {
  const { manifest, files } = await readManifest(root);
  const data = join(root, 'data');
  if (!(await lstat(data)).isDirectory()) throw new Error('The backup data directory is missing or is a link.');
  const verifier = createPrivateStreamer();
  async function check(parts) {
    const path = parts.join('/');
    const expected = files.get(path);
    if (!expected) throw new Error(`The backup manifest is missing ${path}.`);
    if (target) {
      const saved = await copyFile(data, target, parts);
      if (saved.size !== expected.size || saved.sha256 !== expected.sha256) {
        throw new Error(`Backup file failed verification: ${path}.`);
      }
      if (expected.executable && process.platform !== 'win32') await chmod(join(target, ...parts), 0o700);
    } else {
      await verifier.verify({ path: join(data, ...parts), size: expected.size, digest: expected.sha256 })
        .catch(error => { throw new Error(`Backup file failed verification: ${path}.`, { cause: error }); });
    }
    files.delete(path);
  }
  await visitAssets(data, check, true);
  await check([database]);
  if (files.size) throw new Error('The backup is missing one or more files listed in the manifest.');
  if (databaseSchema(join(target ?? data, database)) !== manifest.schema) throw new Error('The backup schema version does not match.');
  return manifest;
}

export async function backupStudio(stateDirectory, backupDirectory) {
  const source = await directory(stateDirectory);
  const path = join(source, database);
  if (!(await lstat(path)).isFile()) throw new Error('Select a Studio state directory with a regular studio.sqlite file.');
  return withNewDirectory(source, backupDirectory, async target => {
    const guard = new DatabaseSync(path);
    try {
      try {
        guard.exec('BEGIN IMMEDIATE');
      } catch (error) {
        throw new Error('Could not lock Studio data. Stop Studio and retry the cold backup.', { cause: error });
      }
      const reader = new DatabaseSync(path, { readOnly: true });
      const data = join(target, 'data');
      const snapshot = join(data, database);
      const capturedAt = new Date().toISOString();
      try {
        await mkdir(data, { mode: 0o700 });
        await writeFile(snapshot, '', { flag: 'wx', mode: 0o600 });
        await backup(reader, snapshot);
      } finally {
        reader.close();
      }
      // A portable backup contains one database file, including when the source uses WAL.
      const saved = new DatabaseSync(snapshot);
      try {
        saved.exec('PRAGMA journal_mode = DELETE');
      } finally {
        saved.close();
      }
      const schema = databaseSchema(snapshot);
      const files = [];
      await visitAssets(source, async parts => files.push(await copyFile(source, data, parts)));
      const hash = createHash('sha256');
      const { handle, info } = await regularFile(snapshot);
      try {
        for await (const chunk of readChunks(handle, 0, info.size - 1)) hash.update(chunk);
      } finally {
        await handle.close();
      }
      files.push({ path: database, size: info.size, sha256: hash.digest('hex'), executable: false });
      const manifest = { format, capturedAt, schema, files };
      await replaceProjectFile(join(target, manifestFile), JSON.stringify(manifest, null, 2) + '\n', 0o600, () => {});
      return manifest;
    } finally {
      guard.close();
    }
  });
}

export async function verifyStudioBackup(backupDirectory) {
  return checkBackup(await directory(backupDirectory));
}

export async function restoreStudioBackup(backupDirectory, stateDirectory) {
  const source = await directory(backupDirectory);
  return withNewDirectory(source, stateDirectory, async target => {
    const record = join(target, recoveryRecord);
    await writeFile(record, '{"complete":false}\n', { flag: 'wx', mode: 0o600 });
    const manifest = await checkBackup(source, target);
    await replaceProjectFile(record, JSON.stringify({
      complete: true, capturedAt: manifest.capturedAt, schema: manifest.schema, restoredAt: new Date().toISOString()
    }, null, 2) + '\n', 0o600, () => {});
    return manifest;
  });
}
