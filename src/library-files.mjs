import { randomUUID } from 'node:crypto';
import { mkdir, realpath, unlink } from 'node:fs/promises';
import { basename, extname, isAbsolute, join } from 'node:path';
import { createPrivateStreamer, saveSnapshot } from './private-media.mjs';
import { inside, regularFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const assetKinds = { image: 'Image', audio: 'Audio', video: 'Video', model: '3D and engine assets', document: 'Document', file: 'Other file' };
const snapshotId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const maxBytes = 512 * 1024 * 1024;
const previewTypes = new Map(Object.entries({
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.flac': 'audio/flac',
  '.mp4': 'video/mp4', '.webm': 'video/webm'
}));
const modelFiles = new Set(['.blend', '.glb', '.gltf', '.fbx', '.obj', '.usdz', '.usd', '.usdc', '.uasset', '.prefab', '.tres', '.tscn']);
const documentFiles = new Set(['.md', '.txt', '.pdf', '.docx', '.odt', '.rtf', '.json', '.canvas', '.csv', '.srt', '.vtt']);

function classify(filename) {
  const extension = extname(filename).toLowerCase();
  const preview = previewTypes.get(extension);
  if (preview) return { kind: preview.split('/')[0], preview };
  if (modelFiles.has(extension)) return { kind: 'model', preview: null };
  if (documentFiles.has(extension)) return { kind: 'document', preview: null };
  return { kind: 'file', preview: null };
}

function attachment(filename) {
  const ascii = filename.replace(/[^a-zA-Z0-9_. -]/gu, '_');
  const encoded = encodeURIComponent(filename).replace(/[!'()*]/gu, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function createLibraryFiles({ sourceDirectory, storageDirectory }) {
  if (sourceDirectory !== undefined && !isAbsolute(sourceDirectory)) {
    throw new Error('Set GAMEBRAIN_LIBRARY_SOURCE_DIR to an absolute path.');
  }
  const stream = createPrivateStreamer();

  async function openSource(input) {
    const parts = required(input, 'Library source file', 2048).split('/');
    if (parts.some(part => !part || part.startsWith('.') || /[\\:\u0000-\u001f\u007f]/u.test(part))) {
      throw new StudioError('Use a file path relative to the Library source folder.');
    }
    try {
      const root = await realpath(sourceDirectory);
      const storage = await realpath(storageDirectory);
      const path = await realpath(join(root, ...parts));
      if (!inside(root, path) || inside(storage, path) || path === storage) throw new Error('File outside its source folder');
      const filename = basename(path);
      if (filename.startsWith('.') || /[\u0000-\u001f\u007f]/u.test(filename)) throw new Error('Invalid asset filename');
      return { filename, ...await regularFile(path) };
    } catch {
      throw new StudioError('Choose a readable asset within the Library source folder.');
    }
  }

  return {
    canImport: sourceDirectory !== undefined,
    async stageVideo(clip, target) {
      if (!snapshotId.test(clip.version_id) || !classify(clip.filename).preview?.startsWith('video/')) {
        throw new StudioError('The selected source is outside the Library’s supported video formats.');
      }
      const { handle, info } = await regularFile(join(storageDirectory, clip.version_id));
      try {
        if (info.size !== clip.size) throw new StudioError('A stored source no longer matches its pinned version.', 409);
        const snapshot = await saveSnapshot(handle, info, target);
        if (snapshot.sha256 !== clip.sha256) throw new StudioError('A stored source no longer matches its pinned version.', 409);
      } finally {
        await handle.close();
      }
    },
    async attach(input, save) {
      if (!sourceDirectory) throw new StudioError('Library import is unavailable on this host.');
      await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
      const { filename, handle, info } = await openSource(input);
      let saved;
      let retained = false;
      try {
        if (info.size === 0 || info.size > maxBytes) throw new StudioError('Choose a non-empty Library file up to 512 MiB.');
        const id = randomUUID();
        const path = join(storageDirectory, id);
        const snapshot = await saveSnapshot(handle, info, path);
        saved = path;
        const result = await save({ id, filename, ...classify(filename), ...snapshot });
        retained = true;
        return result;
      } finally {
        await handle.close();
        if (saved && !retained) await unlink(saved);
      }
    },
    async serve(request, response, version, preview) {
      if (!snapshotId.test(version.id)) throw new StudioError('This asset version is unavailable.', 404);
      const type = classify(version.filename).preview;
      if (preview && (!type || version.preview !== type)) throw new StudioError('This asset has no inline preview.', 404);
      return stream(request, response, { path: join(storageDirectory, version.id), size: version.size, digest: version.sha256,
        type: preview ? type : 'application/octet-stream', disposition: preview ? undefined : attachment(version.filename) });
    }
  };
}
