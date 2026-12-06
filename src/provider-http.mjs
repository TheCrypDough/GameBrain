import { StudioError } from './studio-fields.mjs';

export async function* limitedBody(stream, limit, provider) {
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    if (bytes > limit) throw new StudioError(provider + ' output exceeded the Studio size limit.');
    yield chunk;
  }
}

export async function providerJson(stream, provider, limit = 128 * 1024) {
  const chunks = [];
  for await (const chunk of limitedBody(stream, limit, provider)) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
