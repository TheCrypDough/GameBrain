import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { canRenderCut } from './film-runner.mjs';
import { higgsfieldSpecialist, shotPromptLimit, shotResolutions } from './higgsfield-runner.mjs';
import { canConsultSpecialists } from './specialist-roster.mjs';
import { e, layout } from './studio-pages.mjs';
import { briefPrompt, marks, reviewChecks, shotCrew, watchFrame } from './shot-direction.mjs';
import { cameraWords, extensions, measuredCamera, time, timingWords } from './shot-timing.mjs';

export const shotPageStyle = await readFile(new URL('./shot-room.css', import.meta.url), 'utf8');
const field = (name, value) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const scopeFields = scope => field('scopeId', scope.id) + field('requestId', randomUUID());
const options = (list, selected) => Object.entries(list).map(([k, title]) =>
  `<option value="${e(k)}"${k === selected ? ' selected' : ''}>${e(title)}</option>`).join('');
const clip = (src, label) => `<video muted controls preload="metadata" aria-label="${e(label)}" playsinline src="${src}"></video>`;

function form({ base, path, source, shots, scope, text, render, study }) {
  if (!canConsultSpecialists(scope) || !canRenderCut(scope) || !text || !render) {
    return `<section><h2>Prepare a rehearsal</h2>
      <p>Use a local text model and FFmpeg. Give Local specialist conversations permission to plan and the Local FFmpeg worker permission to render.</p>
      <a href="${base}/missions?agents=1#scope">Review project permissions</a></section>`;
  }
  const selected = study?.request;
  const segment = shots.find(s => s.first === selected?.plan.first) ?? shots[0];
  const total = selected?.plan.duration ?? Math.max(Math.ceil(segment.seconds), 4);
  return `<form method="post" action="${path}" data-rehearse>
    ${scopeFields(scope)}${field('sha256', source.preview.sha256)}
    <h2>Stage a single move</h2>
    <label>Camera shot<select name="first">${shots.map(shot =>
      `<option value="${shot.first}" data-start="${shot.sourceOffset / shot.fps}" data-length="${shot.seconds}"
        data-camera="${e(cameraWords(measuredCamera(source.blender, shot)))}"${shot === segment ? ' selected' : ''}>
        Frames ${shot.first}–${shot.last} · ${time(shot.seconds)}</option>`).join('')}</select></label>
    <label>What happens on screen?<textarea required name="brief" maxlength="600" rows="4" dir="auto"
      placeholder="The post hides a red boat. Reveal its dark mast between two lit boats.">${e(selected?.brief)}</textarea></label>
    <label>Camera note (optional)<textarea name="blocking" maxlength="300" rows="2" dir="auto"
      placeholder="Keep both lit boats in the frame as the post clears.">${e(selected?.blocking)}</textarea></label>
    <details${selected?.poses ? ' open' : ''}><summary>Set the first or last picture</summary>
      <p>Keep your wording for either pose. The team will stage the movement between them.</p>
      <label>Opening picture<input name="opening" dir="auto" minlength="2" maxlength="200"
        placeholder="Both lamps glow on either side of a post." value="${e(selected?.poses?.opening)}"></label>
      <label>Final picture<input name="ending" dir="auto" minlength="2" maxlength="200"
        placeholder="One dark mast stands between the lamps." value="${e(selected?.poses?.ending)}"></label>
    </details>
    <div class="shot-inputs">
      <label>Seconds<input type="number" min="4" max="30" name="duration" required value="${total}"></label>
      <label>Extra time<select name="extension">${options(extensions, selected?.plan.mode)}</select></label>
    </div>
    <p data-time-hint aria-live="polite">Use 4–30 seconds for Seedance 2.5. Fit the whole camera shot.</p>
    <button class="action">${scope.mode === 'yolo' ? 'Run local rehearsal' : 'Draft local rehearsal'}</button>
    <p class="muted">Five specialists and a silent preview. Your original stays intact. No provider account or credits needed.</p>
  </form>`;
}

function providerForm({ base, path, source, study, provider, scope, results }) {
  const { id, prompt, request, preview } = study;
  const enabled = provider && scope?.agents.includes(higgsfieldSpecialist.id) && scope.actions.includes('render');
  return `<section class="shot-paper">
    <div class="shot-label"><h2>Shot prompt</h2><span>Text to video</span></div>
    <form method="post" action="${path}/${id}/higgsfield">
      <div class="shot-versions" role="group" aria-label="Prompt version" hidden>
        <button type="button" class="quiet" aria-pressed="true" data-version="team">Team draft</button>
        <button type="button" class="quiet" aria-pressed="false" data-version="brief">My brief + timing</button>
      </div>
      <label>Editable direction<textarea dir="auto" rows="11" required maxlength="${shotPromptLimit}" name="prompt">${e(prompt)}</textarea></label>
      <template data-brief>${e(briefPrompt(request))}</template>
      <button class="quiet" type="button" data-download hidden>Save prompt as text</button>
      <p class="muted">Edits stay in each version while this page is open. Download the version you want to keep before leaving.</p>
      ${enabled ? `<details><summary>Prepare a Higgsfield request</summary>
        ${scopeFields(scope)}${field('fingerprint', preview.sha256)}
        <p>Seedance 2.5 · ${request.plan.duration} s · ${request.plan.ratio} · silent</p>
        <label>Local take name<input name="title" dir="auto" required maxlength="100" value="${e(source.title)}"></label>
        <label>Resolution<select name="resolution">${options(shotResolutions, '480p')}</select></label>
        <p>Review the edited text for private material. Only the prompt and generation settings go to Higgsfield after a separate credit approval. No video or Blender file is uploaded.</p>
        <button class="action">Draft request for approval</button>
      </details>` : `<p class="muted"><a href="${base}/content/higgsfield">Higgsfield setup</a> and Render permission are needed for a generation request.</p>`}
    </form>
    ${results.length ? `<h3>Requests from this rehearsal</h3>
      <ul>${results.map(result => `<li><a href="${base}/missions/${e(result.id)}">${e(result.title)}</a> · ${e(result.status || result.state)}
        ${result.jobId ? `<a href="${path}/${id}?take=${e(result.jobId)}">Compare returned shot</a>` : ''}</li>`).join('')}</ul>` : ''}
  </section>`;
}

function screening({ base, path, source, study, available, results, returned, canPin }) {
  const { id, request, parts, prompt, preview, failed, state, reports } = study;
  const { plan } = request;
  const check = parts[shotCrew.length - 1];
  const link = base + '/missions/' + id;
  const matching = returned && results.some(row => row.jobId === returned.id);
  return `<section>
    <div class="shot-label"><h2>Rehearsal</h2><span>${plan.frames} frames · ${plan.rate} fps</span></div>
    <p dir="auto">${e(request.brief)}</p>
    ${request.poses ? `<details><summary>Your fixed pictures</summary>
      ${request.poses.opening ? `<p dir="auto">Start · ${e(request.poses.opening)}</p>` : ''}
      ${request.poses.ending ? `<p dir="auto">End · ${e(request.poses.ending)}</p>` : ''}
    </details>` : ''}
    ${preview ? `<div class="shot-player" data-seconds="${plan.duration}" data-rate="${plan.rate}">
      <div class="shot-pictures">
        <figure>${clip(path + '/' + id + '/preview', 'Rehearsal')}<figcaption>Local timing · ${plan.duration} s</figcaption></figure>
        ${returned ? `<figure>${clip(base + '/content/higgsfield/' + returned.id + '/preview', 'Comparison take')}
          <figcaption>${matching ? 'Returned shot' : 'Other take in this project'} · ${e(returned.title)} · ${time(returned.durationSeconds)}</figcaption></figure>` : ''}
      </div>
      <div class="shot-transport" hidden>
        <button class="action" data-play type="button">${returned ? 'Play both' : 'Play'}</button>
        <input type="range" aria-label="Rehearsal frame" min="1" max="${plan.frames}" value="1">
        <span data-clock>Frame 1</span>
      </div>
      <div class="shot-marks" hidden>${Object.entries(marks).map(([key, label]) =>
        `<button type="button" class="quiet" data-frame="${watchFrame(plan, key)}">${label}</button>`).join('')}</div>
      <p role="status" data-error></p>
    </div>` : ''}
    ${check ? `<div class="shot-check"><strong>Cinematics &amp; Editorial Lead</strong>
      <p>${marks[check.mark]} · frame ${watchFrame(plan, check.mark)+1}. ${reviewChecks[check.check]}</p>
      <strong>Continuity Editor</strong><p>${e(reports.at(-2).answer)}</p></div>` : ''}
    ${returned ? `<p class="muted">Both videos use the same elapsed seconds, muted. A shorter take stops on its last frame. Compare visually before deciding.</p>
      <a href="${base}/content/higgsfield">Review and pin a returned take</a>` : ''}
    ${prompt && available.length ? `<form class="shot-pick" method="get" action="${path}/${id}">
      <label>Compare a finished Higgsfield take<select name="take">${options(Object.fromEntries(available.map(shot =>
        [shot.id, shot.title + ' · ' + time(shot.durationSeconds)])), returned?.id)}</select></label>
      <button class="quiet">Open comparison</button></form>` : ''}
    ${!prompt ? `<p><a class="action" href="${link}">${failed ? 'Review the interrupted rehearsal' : state === 'draft' ? 'Approve the local mission' : 'Check local progress'}</a></p>` : ''}
    <p>${timingWords(plan)}</p>
    ${prompt && canPin ? `<form method="post" action="${path}/${id}/pin">
      ${field('fingerprint', preview.sha256)}
      <button class="quiet">Pin silent rehearsal to Library</button>
      <p class="muted">Use this local MP4 in a cut or a game. The original stays unchanged.</p>
    </form>` : ''}
    <details><summary>Team notes · ${reports.length} of ${shotCrew.length}</summary>
      <p>The text team uses your brief and recorded movement. Only the viewer can check the picture.</p>
      ${reports.map(report => `<h3>${e(report.specialist)}</h3><p dir="auto">${e(report.answer)}</p>`).join('')}
      <a href="${link}">Open local mission</a>
    </details>
    <details><summary>Original Blender preview · frames ${plan.first}–${plan.last} selected</summary>
      ${clip(base + '/content/renders/' + source.id + '/preview', 'Original render')}
      <p>${cameraWords(plan.camera) || 'Camera movement and lens were not recorded.'}</p>
    </details></section>`;
}

function original({ source, base, shots }) {
  const note = cameraWords(measuredCamera(source.blender, shots[0]));
  return `<section data-source>
    <div class="shot-label"><h2>Blender original</h2><span>${source.blender.frames} frames · ${source.blender.fps} fps</span></div>
    ${clip(base + '/content/renders/' + source.id + '/preview', 'Full Blender render')}
    <div class="shot-check"><strong>Camera direction from Blender</strong>
      <p data-direction>${note || 'No camera measurements for this shot. Describe the movement in your camera note.'}</p>
    </div>
  </section>`;
}

function guidance() {
  return `<details class="shot-team"><summary>What will the team do?</summary>
    <p>The Film Director sets the first and last images. The Blender Camera and Shots Specialist uses recorded motion and lens data to suggest a framing test.</p>
    <p>The Video Prompt Specialist describes the action. The Continuity Editor chooses between the proposed staging and your brief. The Cinematics &amp; Editorial Lead picks a frame for you to check.</p>
    <p>They work from text and camera measurements. You judge the picture. Try describing a change someone can see, then check that the final frame makes it clear.</p>
  </details>`;
}

export function shotPage(ctx) {
  const { base, source, study, history, path } = ctx;
  const earlier = history.filter(row => row.id !== study?.id);
  return layout('Shot direction', `<div class="shot-room">
    <div class="stage-heading">
      <a class="back" href="${base}/content/shots#render-${e(source.id)}">← Blender shots</a>
      <h1 dir="auto">${e(source.title)}</h1>
    </div>
    <div class="shot-layout">
      <div>
        ${study ? screening(ctx) : original(ctx)}
        ${guidance()}
      </div>
      <div>
        ${study?.prompt ? providerForm(ctx) : ''}
        ${study ? `<details><summary>Try another timing or direction</summary>${form(ctx)}</details>` : form(ctx)}
      </div>
    </div>
    ${earlier.length ? `<section class="shot-earlier"><h2>Other rehearsals</h2>
      <ol>${earlier.map(row => `<li><a href="${path}/${e(row.id)}">${e(row.title)} · ${row.plan.duration} s · ${e(extensions[row.plan.mode])}</a>
      · ${e(row.state)}</li>`).join('')}</ol></section>` : ''}
    </div><script defer src="/shot-playback.js"></script>`, 'studio');
}
