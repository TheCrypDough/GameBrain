import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, opendir, realpath, rm } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { required, StudioError } from './studio-fields.mjs';
import { inside, readChunks, regularFile } from './studio-files.mjs';

const limit = 512 * 1024 * 1024;
const maxEntries = 2048;
const topPage = 'index.html';
const types = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.vtt': 'text/vtt', '.txt': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream', '.data': 'application/octet-stream', '.pck': 'application/octet-stream',
  '.ktx2': 'image/ktx2'
}));
const buildId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const segment = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,254}$/u;
const fileIdentity = info => [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join(':');

export const webBuildFingerprint = build => createHash('sha256').update(JSON.stringify(build.files)).digest('hex');

function mime(path) {
  const extension = extname(path).toLowerCase();
  return extension === '.html' && path !== topPage ? null : types.get(extension);
}

async function* walk(directory, parents = []) {
  if (parents.length >= 24) throw new StudioError('Use an export with at most 23 nested folders.');
  for await (const entry of await opendir(directory)) {
    const parts = [...parents, entry.name];
    if (!segment.test(entry.name) || entry.name.endsWith('.') || (!entry.isDirectory() && !entry.isFile())) {
      throw new StudioError('Use a static export with ordinary file names and regular files.');
    }
    const location = join(directory, entry.name);
    yield { parts, location, folder: entry.isDirectory() };
    if (entry.isDirectory()) yield* walk(location, parts);
  }
}

async function copyFile(input, output, available) {
  const { handle, info } = await regularFile(input);
  try {
    if (info.size > available) throw new StudioError('Web builds can contain up to 512 MiB of files.', 413);
    await mkdir(dirname(output), { recursive: true, mode: 0o700 });
    const sink = await open(output, 'wx', 0o600);
    const hash = createHash('sha256');
    async function* chunks() {
      for await (const chunk of readChunks(handle, 0, info.size - 1)) {
        hash.update(chunk);
        yield chunk;
      }
    }
    try {
      await sink.writeFile(chunks());
      await sink.sync();
    } finally {
      await sink.close();
    }
    const after = await handle.stat();
    if (after.size !== info.size || after.mtimeMs !== info.mtimeMs || after.ctimeMs !== info.ctimeMs) {
      throw new StudioError('The export changed during import. Try again after the build finishes.', 409);
    }
    return { bytes: info.size, sha256: hash.digest('hex') };
  } finally {
    await handle.close();
  }
}

function assetPolicy(origin, prefix) {
  const source = origin + prefix;
  return [
    "sandbox allow-scripts allow-pointer-lock",
    "default-src 'none'",
    `script-src ${source} 'unsafe-inline' 'wasm-unsafe-eval'`,
    `style-src ${source} 'unsafe-inline'`,
    `img-src ${source} data: blob:`, `media-src ${source} blob:`, `font-src ${source} data:`,
    // GLTFLoader uses blob fetches to decode images embedded in a model.
    `connect-src ${source} blob:`, `worker-src ${source} blob:`,
    "base-uri 'none'", "form-action 'none'", `frame-ancestors ${origin}`
  ].join('; ');
}

export function createWebBuilds({ sourceDirectory, storageDirectory }) {
  if (sourceDirectory !== undefined && !isAbsolute(sourceDirectory)) throw new Error('Set GAMEBRAIN_WEB_SOURCE_DIR to an absolute path.');
  const verified = new Map();

  async function verifyAsset(handle, info, asset, key) {
    if (info.size !== asset.bytes) throw new StudioError('The saved web build file changed.', 409);
    const identity = fileIdentity(info);
    if (verified.get(key) === identity) return;
    const hash = createHash('sha256');
    for await (const chunk of readChunks(handle, 0, info.size - 1)) hash.update(chunk);
    if (hash.digest('hex') !== asset.sha256 || fileIdentity(await handle.stat()) !== identity) {
      throw new StudioError('The saved web build file changed.', 409);
    }
    if (verified.size >= maxEntries) verified.delete(verified.keys().next().value);
    verified.set(key, identity);
  }

  async function openAsset(build, asset) {
    const segments = asset.path.split('/');
    if (!buildId.test(build.id) || !mime(asset.path) || !segments.every(part => segment.test(part))) {
      throw new StudioError('Web build file unavailable.', 404);
    }
    try { return await regularFile(join(storageDirectory, build.id, ...segments)); } catch {
      throw new StudioError('Web build file unavailable.', 404);
    }
  }

  async function sourceFolder(value) {
    if (!sourceDirectory) throw new StudioError('Web build import is unavailable on this host.');
    const path = required(value, 'Web build folder', 1024);
    const parts = path === '.' ? [] : path.split('/');
    if (!parts.every(part => segment.test(part) && !part.endsWith('.'))) throw new StudioError('Use a folder inside the web build source directory.');
    try {
      const root = await realpath(sourceDirectory);
      const folder = await realpath(join(root, ...parts));
      if (folder !== root && !inside(root, folder)) throw new Error('Outside source');
      const directory = await opendir(folder);
      await directory.close();
      return folder;
    } catch {
      throw new StudioError('Use a readable export folder inside the web build source directory.');
    }
  }

  async function snapshot(directory, save) {
    const source = await realpath(directory);
    const id = randomUUID();
    await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
    const storage = await realpath(storageDirectory);
    if (source === storage || inside(source, storage) || inside(storage, source)) {
      throw new StudioError('Choose a web export folder separate from the Studio web build storage.');
    }
    const target = join(storage, id);
    await mkdir(target, { mode: 0o700 });
    let retained = false;
    try {
      const files = [];
      let entries = 0;
      let bytes = 0;
      for await (const { parts, location, folder } of walk(source)) {
        if (++entries > maxEntries) throw new StudioError('Web builds can contain up to 2048 entries.', 413);
        if (folder) continue;
        const path = parts.join('/');
        if (!mime(path)) throw new StudioError(`Unsupported web build file ${path}.`);
        const actual = await realpath(location);
        if (!inside(source, actual) || actual !== location) throw new StudioError('The export contains a linked file.');
        const copied = await copyFile(actual, join(target, ...parts), limit - bytes);
        files.push({ path, ...copied });
        bytes += copied.bytes;
      }
      if (!files.some(file => file.path === topPage && file.bytes > 0)) throw new StudioError('Include an index.html entry point in the web export.');
      files.sort((a, b) => a.path.localeCompare(b.path, 'en'));
      const result = await save({ id, files, bytes });
      retained = true;
      return result;
    } finally {
      if (!retained) await rm(target, { recursive: true, force: true });
    }
  }

  return {
    canImport: sourceDirectory !== undefined,
    async verify(build) {
      for (const asset of build.files) {
        const { handle, info } = await openAsset(build, asset);
        try { await verifyAsset(handle, info, asset, `${build.id}/${asset.path}`); }
        finally { await handle.close(); }
      }
    },
    async attach(value, save) { return snapshot(await sourceFolder(value), save); },
    snapshot,
    async serve(response, build, path, origin, prefix) {
      const relativePath = path || topPage;
      const type = mime(relativePath);
      const asset = build.files.find(file => file.path === relativePath);
      if (!asset) throw new StudioError('Web build file unavailable.', 404);
      const { handle, info } = await openAsset(build, asset);
      try {
        await verifyAsset(handle, info, asset, `${build.id}/${relativePath}`);
        response.writeHead(200, {
          'Content-Type': type, 'Content-Length': info.size,
          'Content-Security-Policy': assetPolicy(origin, prefix), 'Referrer-Policy': 'no-referrer',
          'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin'
        });
        await pipeline(readChunks(handle, 0, info.size - 1), response);
      } finally {
        await handle.close();
      }
    }
  };
}
