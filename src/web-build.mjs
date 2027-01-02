import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, open, opendir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { required, StudioError } from './studio-fields.mjs';
import { assertPortablePaths, inside, readChunks, regularFile } from './studio-files.mjs';
import { byteRange, saveSnapshot } from './private-media.mjs';
import { receiveWebUpload, zipWebFiles } from './web-upload.mjs';

const limit = 512 * 1024 * 1024;
const maxEntries = 2048;
const topPage = 'index.html';
const archiveTimestamp = new Date(1980, 0, 1);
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
const validSegment = part => segment.test(part) && !part.endsWith('.');
const validZipSegment = part => validSegment(part) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(part);
const fileIdentity = info => [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join(':');

export const webBuildFingerprint = build => createHash('sha256').update(JSON.stringify(build.files)).digest('hex');

export function copyAsset(webBuilds, build, file) {
  return { path: file.path, source: { ...file, size: file.bytes },
    openVerified: (_, use) => webBuilds.withVerifiedAsset(build, file, use) };
}

// Private export only. Put the validated route in the template's inert header
// without buffering a whole landscape or altering the stored revision.
async function* cameraCopy(chunks, sequence) {
  const tag = Buffer.from('<meta name="gamebrain-sequence" content="">');
  let prefix = Buffer.alloc(0);
  for await (const chunk of chunks) {
    if (!prefix) { yield chunk; continue; }
    prefix = Buffer.concat([prefix, chunk]);
    const index = prefix.indexOf(tag);
    if (index >= 0 && index < 1024) {
      yield prefix.subarray(0, index);
      const content = Buffer.from(JSON.stringify(sequence)).toString('base64');
      yield Buffer.from(`<meta name="gamebrain-sequence" content="${content}">`);
      yield prefix.subarray(index + tag.length);
      prefix = null;
    } else if (prefix.length > 1024 + tag.length) throw new StudioError('No camera sequence slot in this build.', 409);
  }
  if (prefix) throw new StudioError('Incomplete camera sequence player.', 409);
}

export function portableWorld(build,sequence=null){
  const [asset] = build.files;
  const episode = !sequence && ['radio-film', 'character-scene', 'harbor', 'street', 'story-paths', 'interactive-scene', 'branching-film'].includes(build.provenance?.source);
  const location=!sequence&&build.provenance?.source==='location-game'&&build.provenance.engine==='three'&&
    build.provenance.version===1&&!!build.locationGame;
  const scan = !sequence && build.provenance?.source === 'scan-game' && build.provenance.engine === 'webgl' &&
    build.provenance.version === 1 && !!build.scanGame;
  const opening = !sequence && build.provenance?.source === 'title-game' && build.provenance.engine === 'browser' &&
    build.provenance.version === 1 && !!build.openingGame;
  const three = (episode || build.provenance?.source === 'environment') && build.provenance?.engine === 'three';
  if(build.provenance?.offlineHtml!==true||(!scan&&!three&&!opening&&!location)||build.files.length!==1||asset.path!==topPage)return;
  return {asset,episode,scan,opening,...(location&&{location})};
}

export async function downloadWebBuild(response, build, webBuilds, format = null, sequence = null) {
  if (format === 'html') {
    const portable=portableWorld(build,sequence);
    if(!portable)throw new StudioError('This revision has no single-file world.',404);
    const {asset,episode,scan,opening}=portable;
    await webBuilds.verify(build);
    response.setHeader('Content-Type', 'application/octet-stream');
    const type = opening||portable.location ? 'game' : scan ? 'walk' : sequence ? 'sequence' : ['harbor','street'].includes(build.provenance.source) ? build.provenance.source : !episode ? 'world' : build.provenance.source === 'radio-film' ? 'radio' : build.provenance.source === 'branching-film' ? 'film' : 'scene';
    response.setHeader('Content-Disposition', `attachment; filename="gamebrain-${type}-${build.id}.html"`);
    response.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const chunks = webBuilds.archiveChunks(build, asset);
    return await pipeline(Readable.from(sequence ? cameraCopy(chunks, sequence) : chunks, { objectMode: false }), response);
  }
  await webBuilds.verify(build);
  const archive = new ZipFile();
  const active = new Set();
  archive.on('error', error => archive.outputStream.destroy(error));
  for (const file of build.files) {
    archive.addReadStreamLazy(file.path, { size: file.bytes, compress: false, mtime: archiveTimestamp, forceDosTimestamp: true }, callback => {
      const stream = Readable.from(webBuilds.archiveChunks(build, file), { objectMode: false });
      active.add(stream);
      stream.once('error', error => archive.outputStream.destroy(error));
      stream.once('close', () => active.delete(stream));
      callback(null, stream);
    });
  }
  const kind = build.playableFilm ? 'playable-film' : 'browser-build';
  response.setHeader('Content-Type', 'application/zip');
  response.setHeader('Content-Disposition', `attachment; filename="gamebrain-${kind}-${build.id}.zip"`);
  const output = pipeline(archive.outputStream, response);
  try {
    archive.end();
    await output;
  } finally {
    for (const stream of active) stream.destroy();
  }
}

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

function assetPolicy(origin, prefix, frameAncestors) {
  const source = origin + prefix;
  return [
    "sandbox allow-scripts allow-pointer-lock",
    "default-src 'none'",
    `script-src ${source} 'unsafe-inline' 'wasm-unsafe-eval'`,
    `style-src ${source} 'unsafe-inline'`,
    `img-src ${source} data: blob:`, `media-src ${source} blob:`, `font-src ${source} data:`,
    // GLTFLoader uses blob fetches to decode images embedded in a model.
    `connect-src ${source} blob:`, `worker-src ${source} blob:`,
    "base-uri 'none'", "form-action 'none'", `frame-ancestors ${frameAncestors.join(' ')}`
  ].join('; ');
}

// Serve a temporary entry page with exactly the same isolation and relative
// asset paths as the game. Never render imported HTML in a Studio document.
export function serveRehearsal(request, response, html, origin, prefix) {
  response.writeHead(200, {
    'Content-Type': mime(topPage), 'Content-Length': Buffer.byteLength(html),
    'Content-Security-Policy': assetPolicy(origin, prefix, [origin]), 'Referrer-Policy': 'no-referrer'
  });
  response.end(request.method === 'HEAD' ? undefined : html);
}

async function writeWebStream(output, source, limitBytes, overflow) {
  await mkdir(dirname(output), { recursive: true, mode: 0o700 });
  const sink = await open(output, 'wx', 0o600);
  const hash = createHash('sha256');
  let bytes = 0;
  async function* chunks() {
    for await (const chunk of source) {
      bytes += chunk.length;
      if (bytes > limitBytes) throw overflow();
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
  return { bytes, sha256: hash.digest('hex') };
}

export function createWebBuilds({ sourceDirectory, storageDirectory }) {
  if (sourceDirectory !== undefined && !isAbsolute(sourceDirectory)) throw new Error('Set GAMEBRAIN_WEB_SOURCE_DIR to an absolute path.');
  const verified = new Map();
  let uploading = false;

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

  async function retain(save, populate) {
    const id = randomUUID();
    await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
    const storage = await realpath(storageDirectory);
    const target = join(storage, id);
    await mkdir(target, { mode: 0o700 });
    let retained = false;
    try {
      const files = [];
      let bytes = 0;
      await populate(storage, async (path, copy) => {
        const parts = path.split('/');
        if (parts.length > 24 || !parts.every(validSegment) || !mime(path)) {
          throw new StudioError('Unsupported web build file ' + path + '.');
        }
        const copied = await copy(join(target, ...parts), limit - bytes);
        files.push({ path, ...copied });
        bytes += copied.bytes;
      });
      if (!files.some(file => file.path === topPage && file.bytes > 0)) throw new StudioError('Include an index.html entry point in the web export.');
      files.sort((a, b) => a.path.localeCompare(b.path, 'en'));
      const result = await save({ id, files, bytes });
      retained = true;
      return result;
    } finally {
      if (!retained) await rm(target, { recursive: true, force: true });
    }
  }

  async function snapshot(directory, save) {
    const source = await realpath(directory);
    return retain(save, async (storage, add) => {
      if (source === storage || inside(source, storage) || inside(storage, source)) {
        throw new StudioError('Choose a web export folder separate from the Studio web build storage.');
      }
      let entries = 0;
      for await (const { parts, location, folder } of walk(source)) {
        if (++entries > maxEntries) throw new StudioError('Web builds can contain up to 2048 entries.', 413);
        if (folder) continue;
        const path = parts.join('/');
        const actual = await realpath(location);
        if (!inside(source, actual) || actual !== location) throw new StudioError('The export contains a linked file.');
        await add(path, (output, available) => copyFile(actual, output, available));
      }
    });
  }

  async function receiveWorkerExport(files, download, save) {
    if (!Array.isArray(files) || !files.length || files.length > maxEntries) {
      throw new StudioError('The worker browser export has an invalid file count.', 409);
    }
    let size = 0;
    for (const file of files) {
      const parts = typeof file?.path === 'string' && file.path.split('/');
      if (!parts || file.path.length > 1024 || parts.length > 24 || !parts.every(validZipSegment) || !mime(file.path) ||
          !Number.isSafeInteger(file.bytes) || file.bytes < 0 || typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(file.sha256)) {
        throw new StudioError('The worker returned invalid browser file evidence.', 409);
      }
      size += file.bytes;
      if (size > limit) throw new StudioError('Web builds can contain up to 512 MiB of files.', 413);
    }
    assertPortablePaths(files);
    if (new Set(files.map(file => file.path)).size !== files.length) {
      throw new StudioError('The worker returned duplicate browser file evidence.', 409);
    }
    if (!files.some(file => file.path === topPage && file.bytes > 0)) {
      throw new StudioError('Include an index.html entry point in the web export.', 409);
    }
    return retain(save, async (_storage, add) => {
      for (const [index, file] of files.entries()) {
        await add(file.path, async output => {
          const copied = await writeWebStream(output, await download(index) ?? [], file.bytes,
            () => new StudioError('A worker browser file exceeds its reviewed size.', 409));
          if (copied.bytes !== file.bytes || copied.sha256 !== file.sha256) {
            throw new StudioError('A worker browser file does not match its reviewed size or SHA-256.', 409);
          }
          return copied;
        });
      }
    });
  }

  async function upload(request, save) {
    if (uploading) throw new StudioError('Another browser export is uploading. Try again after it finishes.', 409);
    uploading = true;
    let scratch;
    try {
      await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
      scratch = await mkdtemp(join(storageDirectory, '.upload-'));
      const { path, extension, fields } = await receiveWebUpload(request, scratch, limit);
      return await retain(build => save(fields, build), async (_storage, add) => {
        if (extension === '.html') {
          await add(topPage, (output, available) => copyFile(path, output, available));
          return;
        }
        const validArchivePath = parts => parts.length <= 25 && parts.join('/').length <= 1024 && parts.every(validZipSegment);
        for await (const file of zipWebFiles(path, maxEntries, validArchivePath)) {
          await add(file.path, async (output, available) => {
            if (file.size > available) throw new StudioError('Web builds can contain up to 512 MiB of files.', 413);
            return writeWebStream(output, file.chunks(), available,
              () => new StudioError('Web builds can contain up to 512 MiB of files.', 413));
          });
        }
      });
    } finally {
      try { if (scratch) await rm(scratch, { recursive: true, force: true }); }
      finally { uploading = false; }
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
    // Copy other files from an existing export through the same verified
    // assembly path as media. The destination digest is checked by assemble.
    async withVerifiedAsset(build, asset, use) {
      const { handle, info } = await openAsset(build, asset);
      try {
        await verifyAsset(handle, info, asset, build.id + '/' + asset.path);
        return await use(handle, info);
      } finally { await handle.close(); }
    },
    upload,
    snapshot,
    receiveWorkerExport,
    async assemble(entries, save) {
      if (entries.length > maxEntries) throw new StudioError('Web builds can contain up to 2048 entries.', 413);
      return retain(save, async (_storage, add) => {
        for (const { path, content, source, openVerified } of entries) {
          await add(path, async (output, available) => {
            const size = content?.byteLength ?? source.size;
            if (size > available) throw new StudioError('Web builds can contain up to 512 MiB of files.', 413);
            await mkdir(dirname(output), { recursive: true, mode: 0o700 });
            if (content) {
              await writeFile(output, content, { flag: 'wx', mode: 0o600 });
              return { bytes: size, sha256: createHash('sha256').update(content).digest('hex') };
            }
            const copied = await openVerified(source, (handle, info) => saveSnapshot(handle, info, output));
            if (copied.size !== size || copied.sha256 !== source.sha256) {
              throw new StudioError('A selected film render changed during assembly.', 409);
            }
            return { bytes: copied.size, sha256: copied.sha256 };
          });
        }
      });
    },
    async *archiveChunks(build, asset) {
      const { handle, info } = await openAsset(build, asset);
      try {
        await verifyAsset(handle, info, asset, build.id + '/' + asset.path);
        const hash = createHash('sha256');
        for await (const chunk of readChunks(handle, 0, info.size - 1)) {
          hash.update(chunk);
          yield chunk;
        }
        if (hash.digest('hex') !== asset.sha256) throw new StudioError('The web build changed during export.', 409);
      } finally {
        await handle.close();
      }
    },
    async serve(request, response, build, path, origin, prefix, frameAncestors = [origin]) {
      const relativePath = path || topPage;
      const type = mime(relativePath);
      const asset = build.files.find(file => file.path === relativePath);
      if (!asset) throw new StudioError('Web build file unavailable.', 404);
      const { handle, info } = await openAsset(build, asset);
      try {
        await verifyAsset(handle, info, asset, `${build.id}/${relativePath}`);
        const range = request.method === 'GET' && !request.headers['if-range'] && info.size > 0
          ? byteRange(request.headers.range, info.size) : null;
        const { start, end } = range || { start: 0, end: info.size - 1 };
        response.writeHead(range === false ? 416 : range ? 206 : 200, {
          'Content-Type': type, 'Content-Length': range === false ? 0 : end - start + 1,
          'Accept-Ranges': 'bytes',
          ...(range === false ? { 'Content-Range': 'bytes */' + info.size } :
            range ? { 'Content-Range': 'bytes ' + start + '-' + end + '/' + info.size } : {}),
          'Content-Security-Policy': assetPolicy(origin, prefix, frameAncestors), 'Referrer-Policy': 'no-referrer',
          'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin'
        });
        if (request.method === 'HEAD' || range === false) return response.end();
        await pipeline(readChunks(handle, start, end), response);
      } finally {
        await handle.close();
      }
    }
  };
}
