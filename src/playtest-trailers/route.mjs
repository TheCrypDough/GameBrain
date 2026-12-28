import { StudioError } from '../studio-fields.mjs';
import { controls, defaults } from './plan.mjs';

const uuid = '[a-f0-9-]{36}';
export const trailerRoute = new RegExp(`^/studio/projects/(${uuid})/playtest-trailers/(?:(new)/)?(${uuid})(?:/(edit|render|captions))?$`);

export async function serveTrailer([, p, fresh, id, op], tools) {
  const { store, request, response, check, page, render, printer, libraryFiles, redirect, formData, serveCaptions } = tools;
  const studio = store.trailers, project = store.project(p), base = '/studio/projects/' + p + '/playtest-trailers';
  const canPrint = !!(printer && libraryFiles);
  const { method } = request;
  if (fresh && op) throw new StudioError('Choose a saved trailer.', 404);
  if (method === 'POST' && fresh) {
    const fields = await formData(request, 240000, controls);
    check();
    try {
      const created = studio.save(p, id, fields);
      return redirect(response, base + '/' + created);
    } catch (error) {
      if (!(error instanceof StudioError) || error.status !== 400) throw error;
      return editor(null, fields, error.message);
    }
  }
  if (method === 'POST' && op === 'render') {
    if (!canPrint) throw new StudioError('Enable local FFmpeg for this Studio.', 409);
    const { digest, confirm } = await formData(request, 256, ['digest', 'confirm']);
    if (confirm !== 'yes') throw new StudioError('Review the cut and confirm the local render.');
    check();
    await printer(studio, p, id, digest, check);
    return redirect(response, base + '/' + id + '#watch');
  }
  if (op === 'captions' && (method === 'GET' || method === 'HEAD')) {
    const { result } = studio.open(p, id);
    const track = result && store.content.trailerTrack(p, result.version_id);
    return serveCaptions(response, method, track);
  }
  if (method !== 'GET' || op === 'render') throw new StudioError('Choose a trailer action.', 405);
  const take = fresh ? null : studio.open(p, id);
  return editor(take, take?.fields);

  function editor(take, values, issue) {
    const edit = fresh || op === 'edit';
    const source = take?.plan.source.version_id ?? id;
    const input = edit && studio.input(p, source);
    if (edit && take) {
      const { insert, voice } = take.plan;
      if ((insert && !input.extras.some(item => item.version_id === insert.version_id)) ||
          (voice && !input.voices.some(item => item.version_id === voice.version_id))) {
        throw new StudioError('Pin the original cutaway and voice again to edit this copy.', 409);
      }
    }
    response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; media-src 'self'");
    const cards = edit ? store.workflowOutputs.trailerChoices(p,tools.cards) : null;
    return page(response, render({ project, base, take, edit, input, issue, canPrint, cards, items: studio.list(p, source),
      fields: values ?? defaults(project, input.source) }), issue ? 400 : 200);
  }
}
