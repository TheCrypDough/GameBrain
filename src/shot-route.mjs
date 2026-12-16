import { StudioError } from './studio-fields.mjs';
import { cameraShots } from './shot-timing.mjs';
import { shotPage } from './shot-page.mjs';

export async function directShot([, projectId, renderId, id, action],
  { method, request, response, query, formData, redirect, page, store, runner, reviewMedia, pin, blenderProvenance, signedIn }) {
  const base = '/studio/projects/' + projectId;
  if (!reviewMedia) throw new StudioError('Enable private rehearsal storage on the Studio host.', 409);
  const source = store.content.render(projectId, renderId);
  const shots = cameraShots(source);
  const crew = store.missions.shotDirections;
  const path = base + '/content/renders/' + renderId + '/direction';
  const study = id && crew.read(projectId, renderId, id);
  if (action === 'preview' && ['GET', 'HEAD'].includes(method)) {
    if (!study?.preview) throw new StudioError('Finish the timing study first.', 404);
    return reviewMedia.serve(request, response, study.preview);
  }
  if (method === 'GET' && !action) {
    const pick = query.get('take');
    const returned = pick && study?.prompt && store.content.higgsfieldShot(projectId, pick);
    const scope = store.missions.scope(projectId);
    response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; media-src 'self'");
    return page(response, shotPage({ base, path, source, shots, study, scope, returned, canPin: Boolean(pin),
      results: id ? crew.returns(projectId, id) : [], available: study?.prompt ? store.content.higgsfieldShots(projectId) : [],
      history: crew.recent(projectId, renderId), text: runner.localTextConfigured,
      render: runner.shotPreviewConfigured, provider: study?.prompt && await runner.higgsfieldReady?.() }));
  }
  if (method !== 'POST' || (id && !['higgsfield', 'pin'].includes(action))) throw new StudioError('Use the shot direction controls.', 405);
  const fields = await formData(request, 24576);
  const check = () => {
    if (!signedIn()) throw new StudioError('Sign in again before directing this shot.', 401);
  };
  check();
  if (action === 'pin') {
    if (!pin || !study?.prompt || fields.fingerprint !== study.preview.sha256) {
      throw new StudioError('Review the finished local timing before pinning the clip.', 409);
    }
    const { first, last, duration, rate } = study.request.plan;
    const provenance = { ...blenderProvenance(source), tool: 'Blender and FFmpeg',
      label: `Silent rehearsal · frames ${first}–${last} · ${duration} s · ${rate} fps` };
    const saved = await pin(projectId, study.jobId, study.preview, provenance, 'camera-rehearsal.mp4', (asset, restored) => {
      check();
      if (restored && store.announcements.details(projectId).published?.trailerId === asset.versionId) {
        throw new StudioError('Withdraw the announcement or replace its trailer before restoring this pin.', 409);
      }
      return asset;
    });
    return redirect(response, `/studio/library/assets/${saved.assetId}#version-${saved.versionId}`);
  }
  if (action === 'higgsfield') {
    if (!runner.draftHiggsfield || !study?.prompt) throw new StudioError('Complete a shot rehearsal first.', 409);
    await reviewMedia.verify(study.preview);
    const { plan } = study.request;
    const take = await runner.draftHiggsfield({ prompt: fields.prompt, title: fields.title,
      duration: plan.duration, ratio: plan.ratio, resolution: fields.resolution, audio: 'no' });
    check();
    const next = store.missions.draftDirectedShot(projectId, renderId, id, fields, take);
    return redirect(response, base + '/missions/' + next);
  }
  if (!runner.shotPreviewConfigured || !runner.localTextConfigured) throw new StudioError('Connect local text and FFmpeg.', 409);
  await reviewMedia.verify(source.preview);
  check();
  const next = crew.draft(projectId, renderId, fields, (task, input) => runner.validateTask(task, input));
  return redirect(response, base + '/missions/' + next);
}
