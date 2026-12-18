import { limitedBody } from './provider-http.mjs';
import { StudioError } from './studio-fields.mjs';

// For fixed publisher pages selected by Studio. Never use project text as
// a URL or allow provider text to enter a prompt through this path.
const compact = text => text.toLowerCase().replace(/\s+/gu, '');

export async function checkManual(card, request, { markdown=false } = {}) {
  try {
    const response = await request(card.url, {
      method: 'GET', redirect: 'error', credentials: 'omit',
      headers: { 'User-Agent': 'GameBrain Studio', Accept: markdown ? 'text/html,text/plain,text/markdown' : 'text/html,text/plain' },
      signal: AbortSignal.timeout(10000)
    });
    const type = (response.headers.get('content-type') ?? '').split(';')[0].toLowerCase().trim();
    if (!response.ok || response.redirected || !(['text/html','text/plain','application/xhtml+xml'].includes(type) ||
        markdown && type==='text/markdown')) {
      await response.body?.cancel();
      throw new Error();
    }
    const chunks = [];
    for await (const part of limitedBody(response.body, 2 * 1024 * 1024, 'Input reference')) chunks.push(part);
    const raw = Buffer.concat(chunks).toString('utf8');
    const visible = markdown ? raw.replace(/<!--[^]*?-->|<(script|style)\b[^>]*>[^]*?<\/\1>/giu, ' ') : raw;
    const page = compact(visible.replace(/<[^<>]{1,768}>/gu, ''));
    if (!card.anchors.every(term => page.includes(compact(term)))) throw new Error();
    return { label: card.label, source: card.source ?? card.url, fact: card.fact, checked: new Date().toISOString().slice(0, 10) };
  } catch {
    throw new StudioError('The reference was unavailable or changed. Open the manual before adding a note.', 502);
  }
}
