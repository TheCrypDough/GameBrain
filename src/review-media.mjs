import { createHash, randomUUID } from 'node:crypto';
import { mkdir, realpath, unlink, writeFile } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { createPrivateStreamer, saveSnapshot } from './private-media.mjs';
import { inspectMedia } from './inspect-media.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { inside, regularFile } from './studio-files.mjs';

const maxBytes = 512 * 1024 * 1024;
const types = new Map([['.mp4', 'video/mp4'], ['.webm', 'video/webm']]);
const mediaId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

export function createReviewMedia({ sourceDirectory, storageDirectory }) {
  if (sourceDirectory !== undefined && !isAbsolute(sourceDirectory)) {
    throw new Error('Set GAMEBRAIN_REVIEW_SOURCE_DIR to an absolute path.');
  }
  const stream = createPrivateStreamer();

  function storedMedia(media) {
    if (!media || !mediaId.test(media.id) || !['video/mp4', 'video/webm', 'audio/mpeg', 'audio/wav'].includes(media.type)) {
      throw new StudioError('This private preview is unavailable.', 404);
    }
    return { path: join(storageDirectory, media.id), size: media.size, digest: media.sha256, type: media.type };
  }

  async function snapshot(handle, info, type) {
    if (info.size < 12 || info.size > maxBytes) throw new StudioError('Preview videos must be at most 512 MiB.');
    const signature = Buffer.alloc(12);
    await handle.read(signature, 0, signature.length, 0);
    const matchesType = type === 'video/mp4' ? signature.toString('ascii', 4, 8) === 'ftyp'
      : signature.readUInt32BE(0) === 0x1a45dfa3;
    if (!matchesType) throw new StudioError('Use a video file matching its MP4 or WebM extension.');
    await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
    const id = randomUUID();
    const path = join(storageDirectory, id);
    return { id, type, ...await saveSnapshot(handle, info, path) };
  }

  async function openSource(input) {
    if (!sourceDirectory) throw new StudioError('Local preview import is unavailable on this host.');
    const file = required(input, 'Preview file', 2048);
    const parts = file.split('/');
    const type = types.get(extname(file).toLowerCase());
    if (!type || /[\\:\0]/u.test(file) || parts.some(part => !part || part === '.' || part === '..')) {
      throw new StudioError('Choose an MP4 or WebM file within the host preview source folder.');
    }
    try {
      const root = await realpath(sourceDirectory);
      const path = await realpath(join(root, ...parts));
      if (!inside(root, path)) throw new Error('Preview file is outside the source folder');
      return { ...await regularFile(path), type };
    } catch {
      throw new StudioError('Choose a readable file inside the host preview source folder.');
    }
  }

  return {
    canImport: sourceDirectory !== undefined,
    async retainRender(path) {
      const { handle, info } = await regularFile(path);
      try {
        return await snapshot(handle, info, 'video/mp4');
      } finally {
        await handle.close();
      }
    },
    async retainWave(bytes) {
      if (!Buffer.isBuffer(bytes) || bytes.length <= 44 || bytes.length > 4 * 1024 * 1024) {
        throw new StudioError('Use a short verified WAV.');
      }
      await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
      const id = randomUUID();
      const path = join(storageDirectory, id);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      await writeFile(path, bytes, { flag: 'wx', mode: 0o600 });
      return { id, type: 'audio/wav', size: bytes.length, sha256 };
    },
    async retainAudio(path, limit) {
      const { handle, info } = await regularFile(path);
      try {
        if (!info.size || info.size > limit) throw new StudioError('The finished MP3 exceeds the audio limit.');
        await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
        const id = randomUUID();
        return { id, type: 'audio/mpeg', ...await saveSnapshot(handle, info, join(storageDirectory, id)) };
      } finally {
        await handle.close();
      }
    },
    verify(media) { return stream.verify(storedMedia(media)); },
    archiveChunks(media) { return stream.verifiedChunks(storedMedia(media)); },
    async measureVideo(media) {
      const saved = storedMedia(media);
      return stream.withVerified(saved, async () => {
        const info = await inspectMedia(saved.path, { formatWhitelist: 'mov,matroska,webm' }).catch(() => null);
        if (!info?.durationSeconds || !info.streams.some(s => s.type === 'video')) {
          throw new StudioError('Check this preview with ffprobe on the Studio host before comparing moments.', 409);
        }
        return { id: media.id, sha256: media.sha256, duration: info.durationSeconds };
      });
    },
    // Keep only a verified private copy. The Library rechecks its source
    // after the last byte is read, before a revision can refer to the copy.
    async attachPin(libraryFiles,file,save) {
      if(!['video/mp4','video/webm'].includes(file.preview))throw new StudioError('Choose a pinned video.');
      let copy,kept=false;
      try{
        await libraryFiles.withVerifiedVersion(file,async(handle,info)=>{
          copy=await snapshot(handle,info,file.preview);
        });
        if(copy.sha256!==file.sha256||copy.size!==file.size)throw new StudioError('The pinned video changed.',409);
        const result=await save(copy);
        kept=result.created;
        return result;
      }finally{
        if(copy&&!kept)await unlink(join(storageDirectory,copy.id));
      }
    },
    // Each attached revision owns its preview ID. Only copy when an earlier
    // revision already uses the render, and roll back if the revision fails.
    async attachCaptioned(render, save) {
      const media = render.preview;
      return stream.withVerified(storedMedia(media), async (handle, info) => {
        if (!render.revision_id) return save(media);
        const copy = await snapshot(handle, info, media.type);
        try {
          if (copy.sha256 !== media.sha256 || copy.size !== media.size) throw new StudioError('The source video changed.', 409);
          return await save(copy);
        } catch (error) {
          await unlink(join(storageDirectory, copy.id));
          throw error;
        }
      });
    },
    withVerified(media, use) { return stream.withVerified(storedMedia(media), use); },
    async attach(input, save) {
      const { handle, info, type } = await openSource(input);
      let target;
      let retained = false;
      try {
        const media = await snapshot(handle, info, type);
        target = join(storageDirectory, media.id);
        const result = await save(media);
        retained = true;
        return result;
      } finally {
        await handle.close();
        if (target && !retained) await unlink(target);
      }
    },
    async serve(request, response, media) {
      return stream(request, response, storedMedia(media));
    }
  };
}
