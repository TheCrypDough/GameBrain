import { StudioError } from './studio-fields.mjs';

export async function readMultipartForm(request, { fileLimit, wrongForm, tooLarge, unreadable }) {
  const type = request.headers['content-type'];
  if (type?.split(';')[0] !== 'multipart/form-data') throw new StudioError(wrongForm, 415);
  const limit = fileLimit + 32 * 1024;
  if (Number(request.headers['content-length']) > limit) throw new StudioError(tooLarge, 413);
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new StudioError(tooLarge, 413);
    chunks.push(chunk);
  }
  try {
    return await new Request('http://127.0.0.1/', {
      method: 'POST', headers: { 'Content-Type': type }, body: Buffer.concat(chunks)
    }).formData();
  } catch {
    throw new StudioError(unreadable);
  }
}
