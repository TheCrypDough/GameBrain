import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, realpath, unlink } from 'node:fs/promises';
import { basename, extname, isAbsolute, join } from 'node:path';
import { isBrowserAsset } from './browser-assets.mjs';
import { inspectMedia } from './inspect-media.mjs';
import { createPrivateStreamer, saveSnapshot } from './private-media.mjs';
import { maxInspectionImageBytes, rasterImageTypes } from './raster-image.mjs';
import { inside, readChunks, regularFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const assetKinds = { image: 'Image', audio: 'Audio', video: 'Video', model: '3D and engine assets', document: 'Document', file: 'Other file' };
const snapshotId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
export const maxLibraryFileBytes = 512 * 1024 * 1024;
export const maxReferenceBytes = 12 * 1024;
const previewTypes = new Map(Object.entries({
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.flac': 'audio/flac',
  '.mp4': 'video/mp4', '.webm': 'video/webm'
}));
const modelFiles = new Set(['.ply', '.splat', '.spz', '.blend', '.glb', '.gltf', '.fbx', '.obj', '.usdz', '.usd', '.usdc', '.uasset', '.prefab', '.tres', '.tscn']);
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

export function libraryReferenceLoader(library, files) {
  return (expected) => {
    const version = library.reference(expected.projectId, expected.id);
    if (version.sha256 !== expected.sha256) throw new StudioError('The Library reference changed after review.', 409);
    return files.readReference(version);
  };
}

export function canInspectLibraryImage(version) {
  return rasterImageTypes.has(version.preview) && Number.isSafeInteger(version.size) &&
    version.size >= 16 && version.size <= maxInspectionImageBytes;
}

export function libraryImageLoader(artDirection, files) {
  return expected => {
    const version = artDirection.pinnedImage(expected.projectId, expected.versionId);
    if (version.sha256 !== expected.sha256) throw new StudioError('The Library image changed after review.', 409);
    return files.readImage(version);
  };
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

  async function stage(version, target) {
    if (!snapshotId.test(version.version_id)) throw new StudioError('The selected source has an invalid Library version.');
    const { handle, info } = await regularFile(join(storageDirectory, version.version_id));
    try {
      if (info.size !== version.size) throw new StudioError('A stored source no longer matches its pinned version.', 409);
      const snapshot = await saveSnapshot(handle, info, target);
      if (snapshot.sha256 !== version.sha256) throw new StudioError('A stored source no longer matches its pinned version.', 409);
    } finally {
      await handle.close();
    }
  }

  async function retain(handle, info, { id, filename, sha256 }, save) {
    if (info.size === 0 || info.size > maxLibraryFileBytes) throw new StudioError('Choose a non-empty Library file up to 512 MiB.');
    const path = join(storageDirectory, id);
    const snapshot = await saveSnapshot(handle, info, path);
    try {
      if (sha256 && snapshot.sha256 !== sha256) throw new StudioError('The finished render changed during import.', 409);
      return await save({ id, filename, ...classify(filename), ...snapshot });
    } catch (error) {
      await unlink(path);
      throw error;
    }
  }

  async function retainBuffer(filename, bytes, save) {
    await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
    const id = randomUUID();
    const path = join(storageDirectory, id);
    const handle = await open(path, 'wx', 0o600);
    try {
      try {
        await handle.writeFile(bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
      const saved = await save({ id, filename, ...classify(filename),
        size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
      if (saved.versionId !== id) await unlink(path);
      return saved;
    } catch (error) {
      await unlink(path).catch(() => {});
      throw error;
    }
  }

  async function snapshotFile(file) {
    const { handle, info } = await regularFile(file.path);
    try {
      return await retain(handle, info, { id: randomUUID(), filename: file.filename }, saved => saved);
    } finally {
      await handle.close();
    }
  }

  return {
    canImport: sourceDirectory !== undefined,
    async stageVideo(clip, target) {
      if (!classify(clip.filename).preview?.startsWith('video/')) {
        throw new StudioError('The selected source is outside the Library’s supported video formats.');
      }
      await stage(clip, target);
    },
    async stageBlender(version, target) {
      if (extname(version.filename).toLowerCase() !== '.blend') throw new StudioError('Select a pinned .blend file.');
      await stage(version, target);
    },
    async stageSomaBvh(version, target) {
      if (extname(version.filename).toLowerCase() !== '.bvh') throw new StudioError('Select a pinned SOMA BVH.');
      await stage(version, target);
    },
    async stageBrowserAsset(version, target) {
      if (!isBrowserAsset(version.filename)) throw new StudioError('Select a supported browser asset.');
      await stage(version, target);
    },
    async retainGlb(path, inspect) {
      const { handle, info } = await regularFile(path);
      try {
        if (info.size > maxLibraryFileBytes) throw new StudioError('The GLB exceeds the 512 MiB Library limit.');
        const counts = await inspect(handle, info.size);
        await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
        const snapshot = await retain(handle, info, { id: randomUUID(), filename: 'model.glb' }, saved => saved);
        return { snapshot, counts };
      } finally {
        await handle.close();
      }
    },
    async stageAudio(version, target) {
      if (!['audio/mpeg', 'audio/wav'].includes(classify(version.filename).preview)) {
        throw new StudioError('Select a pinned MP3 or WAV audio file.');
      }
      await stage(version, target);
    },
    async attach(input, save) {
      if (!sourceDirectory) throw new StudioError('Library import is unavailable on this host.');
      await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
      const { filename, handle, info } = await openSource(input);
      try {
        return await retain(handle, info, { id: randomUUID(), filename }, save);
      } finally {
        await handle.close();
      }
    },
    async retainGeneratedSet(files, save) {
      // Stage the whole set before the Library transaction. On a retry, an
      // existing verified version wins and its new duplicate is disposable.
      const staged = [];
      let saved;
      try {
        for (const { filename, bytes } of files) {
          staged.push(await retainBuffer(filename, bytes, snapshot => ({ ...snapshot, versionId: snapshot.id })));
        }
        saved = await save(staged);
        return saved;
      } finally {
        for (const item of staged) {
          if (!saved?.some(row => row.versionId === item.id)) await unlink(join(storageDirectory, item.id));
        }
      }
    },
    // Workers can pass a bounded collection of their own generated paths.
    // Copy from file handles so a multi-panel recording never lives in RAM.
    async retainGeneratedFiles(files, save) {
      await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
      const staged = [];
      let saved;
      try {
        for (const file of files) staged.push(await snapshotFile(file));
        saved = await save(staged);
        return saved;
      } finally {
        for (const item of staged) {
          if (!saved?.some(row => row.versionId === item.id)) await unlink(join(storageDirectory, item.id));
        }
      }
    },
    async retainFilePair(primary, companion, save) {
      await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
      const snapshots = [];
      let retained = false;
      try {
        for (const file of companion ? [primary, companion] : [primary]) {
          snapshots.push(await snapshotFile(file));
        }
        const result = save(...snapshots);
        retained = result.versionId === snapshots[0].id;
        return result;
      } finally {
        if (!retained) await Promise.all(snapshots.map(snapshot => unlink(join(storageDirectory, snapshot.id))));
      }
    },
    async retainTerrainRegion(tiles, save) {
      await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
      const snapshots = [];
      let result;
      try {
        for (const { input, receipt, scene, kit } of tiles) {
          const tile = { input, receipt };
          snapshots.push(tile);
          tile.scene = await snapshotFile(scene);
          tile.kit = await snapshotFile(kit);
        }
        result = save(snapshots);
        return result;
      } finally {
        for (const [index, tile] of snapshots.entries()) {
          if (tile.scene && result?.[index]?.versionId !== tile.scene.id) {
            await unlink(join(storageDirectory, tile.scene.id));
            if (tile.kit) await unlink(join(storageDirectory, tile.kit.id));
          }
        }
      }
    },
    async retainRender(handle, info, media, save, filename = media.type === 'video/mp4' ? 'blender-shot.mp4' : 'voice-take.mp3') {
      if (!snapshotId.test(media.id) || !['video/mp4', 'video/webm', 'audio/mpeg', 'audio/wav'].includes(media.type) || classify(filename).preview !== media.type) {
        throw new StudioError('Select a finished MP4, WebM, MP3 or WAV.');
      }
      await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
      const id = randomUUID();
      const result = await retain(handle, info, { id, filename, sha256: media.sha256 }, save);
      if (result.versionId !== id) await unlink(join(storageDirectory, id));
      return result;
    },
    retainMethod(bytes, save) {
      if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 4096) throw new StudioError('Keep the guide within 4 KiB.');
      return retainBuffer('studio-method.txt', bytes, save);
    },
    async retainHandoff(answer, save) {
      const bytes = Buffer.from(answer, 'utf8');
      if (!bytes.length || bytes.length > maxReferenceBytes) throw new StudioError('Save a non-empty handoff up to 12 KiB.');
      return retainBuffer('specialist-handoff.md', bytes, save);
    },
    retainIcon({ file, bytes }, save) {
      if (!/^[a-z]+-[a-z]+-(?:detail|bold)-\d{2,3}\.png$/u.test(file) || !Buffer.isBuffer(bytes) ||
          bytes.length > maxInspectionImageBytes || !rasterImageTypes.get('image/png')(bytes)) {
        throw new StudioError('Choose a generated PNG icon.', 409);
      }
      return retainBuffer(file, bytes, save);
    },
    async retainArtReplacement(file, save) {
      if (!(file instanceof File) || !file.size) throw new StudioError('Choose a replacement image.');
      if (file.size > maxInspectionImageBytes) throw new StudioError('Replacement images can be up to 4 MiB.', 413);
      const filename = basename(file.name.replaceAll('\\', '/'));
      const extension = extname(filename).toLowerCase();
      const image = rasterImageTypes.get(classify(filename).preview);
      const bytes = Buffer.from(await file.arrayBuffer());
      if (bytes.length < 16 || !image?.(bytes)) throw new StudioError('Choose a PNG, JPEG or WebP replacement image.');
      const stem = basename(filename, extname(filename)).replace(/[^\p{L}\p{N}_ -]+/gu, '_').trim().slice(0, 100);
      return retainBuffer((stem || 'replacement') + extension, bytes, save);
    },
    retainScore(bytes, save) {
      return retainBuffer('score.wav',bytes,save);
    },
    retainRecording(bytes, save) {
      return retainBuffer('voice-take.wav', bytes, save);
    },
    async retainGeneratedImage(bytes, name = 'sorceress-art') {
      if (bytes.length < 16 || bytes.length > maxInspectionImageBytes) throw new StudioError('The generated image size could not be accepted.');
      const types = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
      const format = [...rasterImageTypes].find(([, matches]) => matches(bytes))?.[0];
      if (!format) throw new StudioError('The provider did not deliver a PNG, JPEG or WebP image.');
      return retainBuffer(name + '.' + types[format], bytes, snapshot => ({ ...snapshot, versionId: snapshot.id }));
    },
    async readReference(version) {
      if (!snapshotId.test(version.id) || !['.md', '.txt'].includes(extname(version.filename).toLowerCase()) ||
        version.size < 1 || version.size > maxReferenceBytes) throw new StudioError('Select a Markdown or text reference up to 12 KiB.');
      const path = join(storageDirectory, version.id);
      return stream.withVerified({ path, size: version.size, digest: version.sha256 }, async (handle) => {
        const chunks = [];
        for await (const chunk of readChunks(handle, 0, version.size - 1)) chunks.push(chunk);
        const bytes = Buffer.concat(chunks);
        if (createHash('sha256').update(bytes).digest('hex') !== version.sha256) {
          throw new StudioError('The Library reference changed while it was being read.', 409);
        }
        try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
        catch { throw new StudioError('The Library reference must use UTF-8 text.'); }
      });
    },
    async readImage(version) {
      if (!snapshotId.test(version.id) || !canInspectLibraryImage(version)) {
        throw new StudioError('Choose a PNG, JPEG or WebP Library version up to 4 MiB.');
      }
      const parts = [];
      for await (const chunk of stream.verifiedChunks({ path: join(storageDirectory, version.id), size: version.size, digest: version.sha256 })) {
        parts.push(chunk);
      }
      const bytes = Buffer.concat(parts);
      if (!rasterImageTypes.get(version.preview)(bytes)) throw new StudioError('The Library image does not match its file format.');
      return bytes;
    },
    async serve(request, response, version, preview) {
      if (!snapshotId.test(version.id)) throw new StudioError('This asset version is unavailable.', 404);
      const type = classify(version.filename).preview;
      if (preview && (!type || version.preview !== type)) throw new StudioError('This asset has no inline preview.', 404);
      const downloadType = extname(version.filename).toLowerCase() === '.glb' ? 'model/gltf-binary' : 'application/octet-stream';
      return stream(request, response, { path: join(storageDirectory, version.id), size: version.size, digest: version.sha256,
        type: preview ? type : downloadType, disposition: preview ? undefined : attachment(version.filename) });
    },
    verify(version) {
      if (!snapshotId.test(version.id)) throw new StudioError('This asset version is unavailable.', 404);
      return stream.verify({ path: join(storageDirectory, version.id), size: version.size, digest: version.sha256 });
    },
    async inspectAudio(version) {
      if(!snapshotId.test(version.id)||!['audio/mpeg','audio/wav'].includes(version.preview))
        throw new StudioError('Select a pinned WAV or MP3.',409);
      const input={path:join(storageDirectory, version.id),size:version.size,digest:version.sha256};
      await stream.verify(input);
      try {
        return await inspectMedia(input.path,{formatWhitelist:version.preview==='audio/mpeg'?'mp3':'wav'});
      } catch {
        throw new StudioError('Could not read this sound. Check the original recording and local ffprobe.',409);
      }
    },
    async checkFootage(version, end, probe, colorTags = false) {
      if (!snapshotId.test(version.id)) throw new StudioError('This footage version is unavailable.', 404);
      const input = { path: join(storageDirectory, version.id), size: version.size, digest: version.sha256 };
      await stream.verify(input);
      if (!probe) return;
      let report;
      try { report = await inspectMedia(input.path, { formatWhitelist: 'mov,matroska,webm', colorTags }); }
      catch { throw new StudioError('Could not read the selected video. Check the source and local ffprobe.', 409); }
      const video = report.streams.find(track => track.type === 'video');
      const duration = video?.durationSeconds ?? report.durationSeconds;
      if (!video || !duration || end > Math.round(duration * 1000)) {
        throw new StudioError('A selected shot extends beyond its picture. Shorten the out point or choose a longer take.', 409);
      }
      return report;
    },
    async withVerifiedVersion(version, use) {
      if (!snapshotId.test(version.id)) throw new StudioError('This asset version is unavailable.', 404);
      const input = { path: join(storageDirectory, version.id), size: version.size, digest: version.sha256 };
      const result = await stream.withVerified(input, use);
      await stream.verify(input);
      return result;
    },
    archiveChunks(version) {
      if (!snapshotId.test(version.id)) throw new StudioError('This asset version is unavailable.', 404);
      return stream.verifiedChunks({ path: join(storageDirectory, version.id), size: version.size, digest: version.sha256 });
    }
  };
}
