import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createPrivateStreamer } from './private-media.mjs';
import { StudioError } from './studio-fields.mjs';

export const maxScreenshotBytes = 4 * 1024 * 1024;
const multipartLimit = maxScreenshotBytes + 32 * 1024;
const imageTypes = new Map([
  ['image/png', bytes => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    && bytes.toString('ascii', 12, 16) === 'IHDR'],
  ['image/jpeg', bytes => bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255],
  ['image/webp', bytes => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP']
]);

export async function findingForm(request) {
  const type = request.headers['content-type'];
  if (type?.split(';')[0] !== 'multipart/form-data') throw new StudioError('Use the Workbench finding form.', 415);
  if (Number(request.headers['content-length']) > multipartLimit) throw new StudioError('Screenshots can be up to 4 MiB.', 413);
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > multipartLimit) throw new StudioError('Screenshots can be up to 4 MiB.', 413);
    chunks.push(chunk);
  }
  let form;
  try {
    form = await new Request('http://127.0.0.1/', { method: 'POST', headers: { 'Content-Type': type }, body: Buffer.concat(chunks) }).formData();
  } catch {
    throw new StudioError('The finding form could not be read.');
  }
  const fields = Object.fromEntries(['id', 'title', 'observed', 'expected', 'frameMs'].map(key => [key, form.get(key)]));
  if (Object.values(fields).some(value => typeof value !== 'string' && value !== null)) {
    throw new StudioError('The finding fields must contain text.');
  }
  const image = form.get('image');
  if (image !== null && !(image instanceof File)) throw new StudioError('Choose a screenshot file.');
  return { fields, image: image?.size ? image : null };
}

export function createWorkbenchFiles(storageDirectory) {
  const stream = createPrivateStreamer();
  function snapshot(image) {
    if (!image || !/^[a-f0-9-]{36}$/u.test(image.id) || !imageTypes.has(image.type)) {
      throw new StudioError('This finding has no screenshot.', 404);
    }
    return { path: join(storageDirectory, image.id), size: image.size, digest: image.sha256, type: image.type };
  }
  return {
    async save(file, record) {
      if (!file) return record(null);
      if (file.size > maxScreenshotBytes) throw new StudioError('Screenshots can be up to 4 MiB.', 413);
      const bytes = Buffer.from(await file.arrayBuffer());
      if (bytes.length < 16 || !imageTypes.get(file.type)?.(bytes)) throw new StudioError('Use a PNG, JPEG or WebP screenshot.');
      const id = randomUUID();
      await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
      const path = join(storageDirectory, id);
      const handle = await open(path, 'wx', 0o600);
      try {
        try {
          await handle.writeFile(bytes);
          await handle.sync();
        } finally {
          await handle.close();
        }
        return await record({ id, type: file.type, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
      } catch (error) {
        await unlink(path);
        throw error;
      }
    },
    async readImage(image) {
      const details = snapshot(image);
      if (!Number.isSafeInteger(details.size) || details.size < 1 || details.size > maxScreenshotBytes ||
          !/^[a-f0-9]{64}$/u.test(details.digest)) throw new StudioError('The saved screenshot evidence is invalid.', 409);
      const buffers = [];
      for await (const chunk of stream.verifiedChunks(details)) buffers.push(chunk);
      return Buffer.concat(buffers);
    },
    serve: (request, response, image) => stream(request, response, snapshot(image)),
    verify: image => stream.verify(snapshot(image))
  };
}
