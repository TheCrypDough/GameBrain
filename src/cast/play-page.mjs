import { randomUUID } from 'node:crypto';
import { browserQaProfiles, canRunBrowserQa } from '../browser-qa-plan.mjs';
import { cutPreview } from '../cinematic-page.mjs';
import { canAssembleScene } from '../private-episode.mjs';
import { StudioError } from '../studio-fields.mjs';
import { e, layout, projectPath } from '../studio-pages.mjs';
import { episodeLimit, radioScene } from '../radio-film/scene.mjs';
import { sets, sceneKey } from './episode.mjs';
import { spokenParts } from './dialogue.mjs';
import { pickedRecordings } from './readings-page.mjs';
import { looks } from './look.mjs';
import { acting } from './model.mjs';

const studio = (base, id) => base + '/characters/' + e(id) + '/studio';
const field = (name, value) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const both = (story, voice = () => '') => `<div class="cast-script">
  <p dir="auto">${e(story.greeting)}</p>
  ${voice('greeting')}
  <ol type="A">${story.routes.map((r,i) => `<li><strong dir="auto">${e(r.line)}</strong>
    <p dir="auto">${e(r.reply)}</p>
    <small>${e(acting[r.pose][0])} · ${e(looks.expression[r.expression][0])}</small>
    ${voice(i ? 'B' : 'A')}</li>`).join('')}</ol>
</div>`;

const preview = take => `/studio/library/assets/${e(take.asset_id)}/versions/${e(take.version_id)}/preview`;

function script({ path, original, runner, scope, voices, selected }) {
  if (!canAssembleScene(scope) || !runner.filmAssemblyConfigured) return both(original.lines);
  const add = `<a href="${path.base}/content/voice">Record a take</a> or <a href="${path.base}/content/voice/auditions">audition a voice</a>.`;
  if (!runner.sceneVoicesConfigured || !voices.length) {
    return both(original.lines) + `<p class="muted">${runner.sceneVoicesConfigured ?
      'Pin a WAV or MP3 to give the character a voice. ' + add : 'Enable local FFmpeg to use recordings.'}</p>`;
  }
  const options = key => voices.map(take => `<option value="${e(take.version_id)}" data-file="${preview(take)}"
    ${selected[key] === take.version_id ? 'selected' : ''}>${e(take.title)} · ${e(take.label)}</option>`).join('');
  return `<p class="muted">Pick a recording for any line. Keep each to 12 seconds or less.
    Pinned Kokoro takes follow the sounds of each line. Other recordings follow volume. Check the words and listen for background noise. ${add}</p>
    ${both(original.lines, key => `<div class="cast-spoken">
      <label>${spokenParts[key]} recording<select form="cast-game" name="speech-${key}">
        <option value="">Text only</option>${options(key)}</select></label>
      <audio aria-label="${spokenParts[key]} preview" preload="none" controls hidden></audio>
    </div>`)}
    <script type="module" src="/cast/recordings.mjs"></script>`;
}

function listen(recordings, key) {
  const source = recordings?.[key];
  return source ? `<div class="cast-spoken"><audio aria-label="${spokenParts[key]} recording" preload="none" controls
    src="${preview(source)}"></audio><small>Recording · ${e(source.sha256.slice(0,12))}</small></div>` : '';
}

function clips(path, original, cuts) {
  const { render, saved, lines } = original;
  const selected = render && { ...render, cut_id: path.cut };
  const list = cuts.filter(r => r.preview?.type === 'video/mp4' && r.preview.size <= episodeLimit && r.id !== render?.id);
  if (selected) list.unshift(selected);
  const option = item => {
    const digest = sceneKey(saved, lines, item?.cut_id ?? null, item, item && radioScene(item));
    const value = [item?.cut_id, item?.id, digest].join(':');
    return `<div class="radio-option">
      <label class="radio-choice"><input type="radio" name="opening" form="cast-game" value="${e(value)}"
        ${item?.id === render?.id ? 'checked' : ''} required>
        ${item ? `<span>${e(item.title)} · ${item.durationSeconds.toFixed(2)} s <small>${e(item.id.slice(0,7))}</small></span>` :
          'Start with the written greeting'}</label>
      ${item ? `<div class="cast-selection">${cutPreview(path.base, item)}
        <p class="muted">${item.captions ? 'Includes the saved captions.' :
          'No captions saved. Include any important words in your description.'}</p></div>` : ''}
    </div>`;
  };
  return `<fieldset class="cast-picker"><legend>Opening film</legend>
    ${option(null)}
    ${list.map(option).join('')}
    ${!list.length ? `<p><a href="${path.base}/content">Render a cut up to 64 MiB</a> to add a film.</p>` : ''}
  </fieldset>`;
}

function build({ path, scope, original, runner }) {
  if (!canAssembleScene(scope) || !runner.filmAssemblyConfigured) return `<p>Allow Build for Playable Film Assembly in
    <a href="${path.base}/missions?agents=1#scope">project permissions</a>, then reopen the design.</p>`;
  const { saved, current } = original;
  const test = runner.browserQaConfigured && canRunBrowserQa(scope);
  return `<form id="cast-game" method="post" class="cast-call" action="${path.build}">
    ${field('requestId',randomUUID())}${field('scopeId',scope.id)}${field('take',saved.id)}
    <h2>What players see</h2>
    <label>Scene title<input name="title" maxlength="72" dir="auto" placeholder="The Third Ring" required></label>
    <label>Speaking as<input name="actor" maxlength="80" dir="auto" value="${e(current.name)}" required></label>
    <label>Opening description<textarea name="intro" maxlength="440" dir="auto" rows="3" required
      placeholder="A second bell answers from the lighthouse. No one has lived there since last winter."></textarea></label>
    <label>Setting<select name="setting">${Object.entries(sets).map(([id,label]) =>
      `<option value="${id}">${e(label)}</option>`).join('')}</select></label>
    <p class="muted">The private game includes this script, appearance, movements, the film and captions you choose
      and every recording you select here. Card notes, crew discussions and unselected recordings stay in Studio.</p>
    <label>Private revision label<input name="label" maxlength="80" dir="auto" required></label>
    <label>Playtest<select name="profile">${Object.entries({ ...(test && browserQaProfiles), manual: 'I’ll play both replies' })
      .map(([id, label]) => `<option value="${id}"${id === 'phone' ? ' selected' : ''}>${e(label)}</option>`).join('')}</select></label>
    <button class="action">${scope.mode === 'yolo' ? 'Build private scene' : 'Review build mission'}</button>
  </form>`;
}

export async function openScene({ projectId, cardId, query, fields, store, runner, authorize, reviewMedia }) {
  const { missions, content } = store;
  const { characterScenes } = missions;
  if (fields) {
    if (!runner.filmAssemblyConfigured || !runner.validateTask) throw new StudioError('Set up Playable Film Assembly first.', 409);
    const { original } = characterScenes.selection(projectId, cardId, fields);
    if (original.scene) {
      if (!reviewMedia) throw new StudioError('Studio media storage is unavailable.', 409);
      await reviewMedia.verify(original.scene.preview);
    }
    authorize();
    const mission = characterScenes.draft(projectId, cardId, fields, (task,input) => runner.validateTask(task,input));
    return { mission };
  }
  const take = query.get('take');
  const cut = query.get('cut');
  const original = characterScenes.source(projectId, cardId, take, cut, query.get('render'));
  const base = projectPath(projectId);
  const back = studio(base, cardId);
  const path = { base, cut, build: back + '/play' };
  const recent = characterScenes.recent(projectId, take);
  const scope = missions.scope(projectId);
  const selected = pickedRecordings(store, projectId, cardId, take, query);
  return { page: layout('Playable conversation', `<div class="cast-room">
    <a class="back" href="${back}?take=${e(take)}">← Character studio</a>
    <div class="cast-header"><div><div class="cast-byline">One scene · Two replies</div><h1>Playable conversation</h1></div></div>
    <div class="cast-work"><div>
      ${clips(path,original,content.recentGameCuts(projectId))}
      <h2>Saved lines and reactions</h2>
      ${script({ path, original, runner, scope, selected, voices: content.filmScores(projectId) })}
      <a href="${back}/voice?take=${e(take)}">Voice the scene</a> ·
      <a href="${back}?take=${e(take)}">Edit the performance</a>
    </div>${build({ path, scope, original, runner })}</div>
    ${recent.length ? `<section class="cast-history"><h2>Builds of this performance</h2>
      ${recent.map(row => `<a href="${base}/missions/${e(row.id)}"><strong>${e(row.label)}</strong>
        <span>${row.revisionId ? 'Private revision' : 'Mission'} · ${e(row.state)}</span></a>`).join('')}</section>` : ''}
  </div>`, 'studio') };
}

export function sceneSummary(projectId, plan) {
  const { story, scene, renderId, label, take, cardId, revisionId, check, saved, cutId } = plan;
  const base = projectPath(projectId);
  const back = studio(base, cardId);
  const revision = base + '/revisions/' + e(revisionId);
  return `<section class="radio-summary">
    <h2>${e(story.title)}</h2>
    <p>${e(story.actor)} · ${e(sets[story.setting])} · Private revision ${e(label)}</p>
    <p dir="auto">${e(story.intro)}</p>
    ${both(story, key => listen(plan.recordings, key))}
    ${scene ? `<details><summary>Opening film · ${scene.durationSeconds.toFixed(2)} s</summary>
      ${cutPreview(base, { id: renderId, captions: scene.captions })}
      <code class="preview-hash">${e(scene.preview.sha256)}</code></details>` : ''}
    <p>${check ? e(browserQaProfiles[check.profile]) + ' · Check both replies and restart.' : 'Play both replies yourself.'}</p>
    <div class="row">
      ${saved ? `<a class="action" href="${revision}/play">Play conversation</a>
        <a class="quiet" href="${revision}/play/export?format=html">Download offline scene</a>` : ''}
      <a href="${back}?take=${e(take)}">View saved performance</a>
      <a href="${back}/play?take=${e(take)}${scene ? '&amp;cut=' + e(cutId) + '&amp;render=' + e(renderId) : ''}">Start another build</a>
    </div></section>`;
}
