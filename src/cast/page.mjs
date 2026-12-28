import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { blenderSpecialist } from '../blender-runner.mjs';
import { e, layout, projectPath } from '../studio-pages.mjs';
import { looks, defaultLook } from './look.mjs';
import { castCard, castReview, dialogueFields, dialoguePanel } from './audition.mjs';
import { acting } from './model.mjs';
import { canConsultSpecialists } from '../specialist-roster.mjs';
import { concerns, godotHostTarget, reviewMarks, syncTargets } from './sync.mjs';
import { rehearsalMarks, savedCues } from './rehearsal.mjs';

export const wardrobeCss = await readFile(new URL('./stage.css', import.meta.url), 'utf8');
const jobs = {
  wardrobe: 'Jacket', dye: 'Fabric', hat: 'Headwear', accent: 'Trim', detail: 'Accessory', makeup: 'Makeup',
  face: 'Face shape', skin: 'Skin tone', hair: 'Hair color', cut: 'Hair style', eyes: 'Eyes', beard: 'Facial hair',
  expression: 'Expression', pose: 'Gesture'
};

function select(key, values, picked) {
  return `<label>${jobs[key]}<select name="${key}">
    ${Object.entries(values).map(([id,[title]]) =>
      `<option value="${id}"${id === picked ? ' selected' : ''}>${e(title)}</option>`).join('')}
  </select></label>`;
}

function lipCheck(review, base) {
  return `<details class="cast-cues" data-lip-check hidden>
    <summary>Check lip sync</summary>
    <div class="cast-cue-readout">
      <span data-cue-time></span>
      <label><input type="checkbox" data-face> Close-up</label>
    </div>
    ${review?.alternative ? `<div data-import-poses="${e(JSON.stringify(review.alternative))}">
      <div class="cast-rates" role="group" aria-label="Preview measured Godot poses">
        <button type="button" class="quiet" aria-pressed="true" data-bake="24">24 fps</button>
        <button type="button" class="quiet" aria-pressed="false" data-bake="30">30 fps</button>
      </div>
      <div class="cast-sample"><span data-shape></span><a href="${base}/missions/${e(review.id)}">Godot test</a></div>
    </div>` : ''}
    <svg aria-hidden="true" viewBox="0 0 960 68" preserveAspectRatio="none">
      <path data-cue-chart></path><path data-cue-current></path>
    </svg>
    <div class="cast-marks" role="group" aria-label="Speech marks" data-marks></div>
    <p data-cue-hint></p>
    <div class="cast-cue-play">
      <button class="quiet" type="button" aria-label="Previous frame" data-step="-1">−1</button>
      <button class="action" type="button" data-loop-cue>Replay 1 second</button>
      <button class="quiet" type="button" aria-label="Next frame" data-step="1">+1</button>
    </div>
    ${review?.alternative ? '<small data-rate-help>Preview the measured poses on the same 24 fps clock. Switching rates leaves the saved take unchanged.</small>' : ''}
  </details>`;
}

function castLabel(settings) {
  return settings.actor.name + ' · v' + settings.actor.version + ' · ' + settings.name;
}

function syncForm(base, saved, scope, hostTest) {
  const labels = { sound:'Voice feels out of sync', missing:'Lost shape on export',
    start:'Drift after replay', learn:'Show me what to check' };
  if (!canConsultSpecialists(scope)) return `<p>To check lip sync with the team, allow Plan for
    <a href="${base}/missions?agents=1">Local specialist conversations</a>.</p>`;
  return `<details class="cast-review">
    <summary>Check this take with the team</summary>
    <p>The timing specialist marks one frame. The animation and engine specialists suggest a test.
      The Cinematics &amp; Editorial Lead gives you a question for playback.</p>
    <form method="post" action="${base}/characters/${e(saved.character_id)}/studio/sync">
      <input type="hidden" name="take" value="${e(saved.id)}">
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <label>What should we check?<select name="concern">
        ${Object.keys(concerns).map(id => `<option value="${id}"${id === 'learn' ? ' selected' : ''}>${e(labels[id])}</option>`).join('')}
      </select></label>
      <label>Target specialist<select name="target">
        ${hostTest ? `<option value="${godotHostTarget}">Godot + local test</option>` : ''}
        ${syncTargets.map(role => `<option value="${e(role.id)}"${role.id === (saved.hasScene ? 'blender-build-specialist' : 'three-js-specialist') ? ' selected' : ''}>${e(role.name.replace(/ Specialist$/u, ''))}</option>`).join('')}
      </select></label>
      <label>Version and platform<input name="version" required maxlength="96" placeholder="4.8 on Linux"></label>
      ${hostTest ? `<p class="muted"><strong>Godot + local test</strong> compares a silent copy on this Studio host at 24 and 30 fps. A Test Engineer checks the results. The other options give advice only.</p>` : ''}
      <p class="muted">The local team reads the question, target and timing marks from this save.
        The audio and pictures stay out of the discussion. You’ll check the result in your tool.</p>
      <button class="quiet">${scope.mode === 'yolo' ? 'Run timing review' : 'Draft timing review'}</button>
    </form>
  </details>`;
}

function comparisonForm(base, saved, canIncludeVoice, review) {
  return `<details class="cast-review" data-portable-poses>
    <summary>Compare side by side offline</summary>
    <form method="post" action="${base}/characters/${e(saved.character_id)}/studio/comparison">
      <input type="hidden" name="review" value="${e(review.id)}">
      <input type="hidden" name="take" value="${e(saved.id)}">
      <p>One HTML file with the saved 3D character, both sets of measured poses and a shared timeline. It opens at the biggest difference, or the team mark if both match.</p>
      ${canIncludeVoice ? `<label class="cast-audio">
        <input type="checkbox" name="recording" value="${e(saved.voice_id)}"> Include up to four seconds of the pinned recording
      </label>` : ''}
      <button class="quiet">Download comparison</button>
      <p class="muted">Open it in a browser with WebGL 2. Anyone with the file can view the character and play any included audio. Team notes and project files stay here.</p>
    </form>
  </details>`;
}

function godotForm(base, saved, selected, canIncludeVoice, review) {
  const marks = rehearsalMarks(saved.settings, review);
  return `<details class="cast-review">
    <summary>Rehearse in Godot</summary>
    <p>Check three frames around a mark, try a different import rate and replay the take twice.
      The editable project opens paused in Godot 4.8.</p>
    <form method="post" action="${base}/characters/${e(saved.character_id)}/studio/godot">
      ${review ? `<input type="hidden" name="review" value="${e(review.id)}">` : ''}
      <input type="hidden" name="take" value="${e(saved.id)}">
      <label>Start on<select name="mark">
        ${marks.map(({ label, frame }) => `<option value="${frame}"${frame === selected ? ' selected' : ''}>${label} · frame ${frame}</option>`).join('')}
      </select></label>
      ${canIncludeVoice ? `<label class="cast-audio"><input type="checkbox" name="recording" value="${e(saved.voice_id)}">
        Include the pinned recording (up to 4 seconds)</label>` : ''}
      <button class="quiet">Download Godot project</button>
      <p class="muted">The ZIP includes your saved model and 96 frames of movement.
        ${canIncludeVoice ? 'Only include audio you can use.' : 'The project is silent.'}
        Unzip it, import project.godot and press F5.</p>
    </form>
  </details>`;
}

function savedFiles(base, saved, { allowed, scope, stale, voiceReady, selected, canIncludeVoice, hostTest, review }) {
  if (!saved) return '';
  const { settings } = saved;
  const version = (asset, id) => '/studio/library/assets/' + e(asset) + '/versions/' + e(id) + '/download';
  return `<section class="cast-files" id="pinned">
    <h2>${e(castLabel(settings))}</h2>
    <p>${settings.counts.triangles.toLocaleString('en-US')} triangles · ${acting[settings.pose][0]} · ${settings.levels?.width ? 'Speech sounds' : settings.voice ? 'Voice timing' : 'Silent'}${saved.scene_id ?
      ' · Blender ' + e(settings.blenderVersion) : ''}</p>
    <div class="row">
      <a class="quiet" href="${version(saved.modelAsset, saved.model_id)}">Game model .glb</a>
      ${saved.scene_id ? `<a class="quiet" href="${version(saved.sceneAsset, saved.scene_id)}">Blender scene .blend</a>` : ''}
      <a href="/studio/library/assets/${e(saved.modelAsset)}#version-${e(saved.model_id)}">Open in Library</a>
    </div>
    <p class="muted">These downloads keep the saved performance. Changes in the preview need a new save.</p>
    ${!stale && saved.hasModel && settings.conversation ?
      `<div class="row">
        <a class="action" href="${base}/characters/${e(saved.character_id)}/studio/play?take=${e(saved.id)}">Make this conversation playable</a>
        <a href="${base}/characters/${e(saved.character_id)}/studio/voice?take=${e(saved.id)}">Voice the scene</a>
      </div>` : ''}
    ${!stale && saved.hasModel && voiceReady && reviewMarks(settings).length ? syncForm(base, saved, scope, hostTest) : ''}
    ${!stale && saved.hasModel && review?.alternative && review.question ? comparisonForm(base, saved, canIncludeVoice, review) : ''}
    ${!stale && saved.hasModel ? godotForm(base, saved, selected, canIncludeVoice, review) : ''}
    ${saved.hasScene && allowed ? `<form method="post" action="${base}/characters/${e(saved.character_id)}/studio/screen">
      <input type="hidden" name="take" value="${e(saved.id)}">
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <div class="cast-fields"><label>Camera<select name="camera"><option>Close</option><option>Portrait</option><option>Profile</option></select></label>
        <label>Frame<select name="format"><option value="landscape">Landscape</option><option value="square">Square</option><option value="portrait">Portrait</option></select></label></div>
      <button class="quiet">${scope.mode === 'yolo' ? 'Render four seconds' : 'Draft screen test'}</button>
      <p class="muted">The 96 frames render silently. Add your recording as narration in a cut at 24 fps.</p>
    </form>` : saved.scene_id ? `<p>Pin the scene and allow Blender to render in Missions for a four-second screen test.</p>` : ''}
  </section>`;
}

export function characterStudio({ projectId, card, history, saved, voices, runner, scope, design, casting, reference, opening, mark, review }) {
  const base = projectPath(projectId);
  const path = casting ? base + '/casting/' + casting.id : base + '/characters/' + card.id + '/studio';
  const settings = saved?.settings;
  const scene = design?.scene ?? settings?.conversation ?? (opening && { greeting: opening,
    choiceA: '', replyA: '', poseA: 'agree', expressionA: 'soft',
    choiceB: '', replyB: '', poseB: 'search', expressionB: 'alert' });
  const stale = settings && card.version !== settings.actor.version;
  const showScene = scene && !stale;
  const keep = casting && !casting.request.cardId ? 'Create card and pin design' : 'Save and pin design';
  const appearance = { ...(design?.look ?? settings?.look ?? defaultLook) };
  if (reference) {
    for (const key of ['face', 'skin', 'hair', 'cut', 'eyes', 'beard']) appearance[key] = reference.look[key];
  }
  const costume = ['wardrobe', 'dye', 'hat', 'accent', 'detail', 'makeup'];
  const outfit = look => e(JSON.stringify(Object.fromEntries(costume.map(key => [key, look[key]]))));
  const gesture = design?.pose ?? settings?.pose ?? 'listen';
  const voiceId = settings?.voice?.id;
  const voice = voices.find(item => item.version_id === voiceId);
  const voiceReady = Boolean(voice && runner.measureVoice);
  const cues = voiceReady ? savedCues(settings, review) : [];
  const entry = cues.find(item => String(item.frame) === mark);
  const allowed = Boolean(scope?.agents.includes(blenderSpecialist.id) && scope.actions.includes('render'));
  const native = allowed && runner.portraitScene;
  const fields = keys => `<div class="cast-fields">${keys.map(key => select(key, looks[key], appearance[key])).join('')}</div>`;
  const files = savedFiles(base, saved, { allowed: native, scope, stale, voiceReady, review,
    hostTest:runner.canMeasurePerformance && scope?.agents.includes('gamebrain-godot') && scope.actions.includes('test'),
    selected: entry?.frame, canIncludeVoice: Boolean(voice && runner.portraitWave) });
  const framing = `<button type="button" class="quiet" data-home disabled>Center</button>
    <button type="button" class="quiet" data-png disabled>Transparent PNG</button>`;
  return layout('Character studio · ' + card.name, `<div class="cast-room">
    <a class="back" href="${base}/characters">← Live characters</a>
    <div class="cast-header"><div><div class="cast-byline">${casting ? 'Casting room · Rehearsal' : 'Character studio · Card v' + card.version}</div><h1>${e(card.name)}</h1></div>
      <div class="row">
        ${casting ? '' :
          `${!showScene && !stale ? `<a href="${path}?write=1${saved ? '&amp;take=' + e(saved.id) : ''}">Write my own replies</a>` : ''}
          <a href="${base}/casting?card=${e(card.id)}${saved && !stale ? '&amp;take=' + e(saved.id) : ''}">Direct a conversation</a>
          <a href="${base}/content/voice/auditions?cardId=${e(card.id)}&amp;cardVersion=${card.version}&amp;cardLine=greeting">Audition greeting</a>`}
        ${!casting?`<a href="${base}/actors${saved?'?design='+e(saved.id):''}">${saved?'Animate saved look':'Open Performance Studio'}</a>`:''}
        ${history.length ? `<a href="#looks">Saved designs (${history.length})</a>` : ''}</div>
    </div>
    <div class="cast-work">
      <section class="cast-viewport" aria-label="Screen test" id="screen-test">
        <div class="cast-live">
        <div class="cast-stage" data-cast-background="dusk">
          <canvas id="portrait" aria-label="Upper body character preview" width="620" height="620"></canvas>
          <div class="cast-monitor" aria-hidden="true"><span data-pose>${acting[gesture][0]}</span><span data-frame>01 / 96</span></div>
          <p role="status" data-render-info>Loading the 3D preview…</p>
        </div>
        <div class="cast-tools${showScene ? ' cast-performing' : ''}">
          <button type="button" class="action" data-gesture disabled>Play take</button>
          <label>Turn<input data-turn type="range" min="-180" max="180" step="1" value="-13"></label>
          ${showScene ? '' : framing}
        </div>
        </div>
        ${lipCheck(review, base)}
        ${showScene ? dialoguePanel(scene) : ''}
        ${showScene ? `<div class="row cast-frame-buttons">${framing}</div>` : ''}
        <div class="cast-strip"><label>Lighting<select data-light><option value="dusk">Harbor dusk</option><option value="sun">Daylight</option>
          <option value="stage">Studio</option></select></label>
          <label>Frame<input data-scrub type="range" min="1" max="96" value="${entry?.frame ?? 1}"${entry ? ' data-marked' : ''}></label></div>
        <p class="muted">Four seconds at 24 fps. Turn the model to check the fit. Lighting and view affect the preview and PNG.</p>
      </section>
      <section class="cast-controls" aria-label="Appearance and export">
        ${casting ? castReview(base, casting) : ''}
        ${settings?.conversation?.origin.id ? `<p><a href="${base}/missions/${e(scene.origin.id)}">Original casting team</a></p>` : ''}
        ${stale ?
          `<p class="cast-notice">This look belongs to v${settings.actor.version}. Saving a copy uses the current v${card.version} card.${scene ? ' The old conversation stays with the earlier design.' : ''}</p>` : ''}
        ${files}
        <form method="post" action="${path}" id="cast-form">
          <input type="hidden" name="cardVersion" value="${card.version}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          ${casting ? castCard(casting, card) : ''}
          ${opening ? '<input type="hidden" name="write" value="1">' :
            showScene && saved ? `<input type="hidden" name="conversationId" value="${e(saved.id)}">` : ''}
          ${showScene ? dialogueFields(scene, !casting || Boolean(casting.request.cardId), Boolean(opening)) : ''}
          <details open><summary>Costume and makeup</summary>
            ${reference ? `<p class="muted">Face and hair from ${e(reference.name)}. Compare the wardrobe before saving.</p>
              <div class="row">
                <button type="button" class="quiet" data-outfit="${outfit(reference.look)}">Original costume</button>
                <button type="button" class="quiet" data-outfit="${outfit(design.look)}">Team costume</button>
              </div>` : ''}
            ${fields(costume)}
          </details>
          <details><summary>Face and hair</summary>
            ${fields(['skin','face','eyes','hair','cut','beard'])}
          </details>
          <details open><summary>Performance</summary>
            <div class="cast-fields">${select('expression', looks.expression, appearance.expression)}${select('pose', acting, gesture)}</div>
            ${runner.measureVoice && voices.length ? `<label>Pinned recording<select name="voiceId">
              <option value="">No voice</option>
              ${voices.map(take => `<option value="${e(take.version_id)}" data-source="/studio/library/assets/${e(take.asset_id)}/versions/${e(take.version_id)}/preview"${take === voice ? ' selected' : ''}>${e(take.title)} · ${e(take.label)}</option>`).join('')}
            </select></label>
            <p class="muted">Use a clear voice without music. A pinned Kokoro take uses speech sounds to shape the lips. Other recordings follow volume. Preview the first four seconds.</p>` :
              `<p class="muted">Pin an MP3 or WAV and configure FFmpeg on the host to add mouth movement.</p>`}
            ${voiceId && !voiceReady ? '<p class="cast-notice">The saved voice is unavailable. This preview and new copies start silent.</p>' : ''}
            <audio data-take preload="none" data-levels="${voiceReady ? e(JSON.stringify(settings.levels)) : ''}"
              data-cue-list="${voiceReady ? e(JSON.stringify(cues)) : ''}"></audio>
            <p class="muted" role="status" data-take-info></p>
          </details>
          <label>Design name<input required name="design" maxlength="64" placeholder="Night watch" value="${e(design?.design)}" dir="auto"></label>
          <label>Save to Library<select name="output"><option value="model">Animated GLB</option>
            ${native ? '<option value="scene">GLB and editable Blender scene</option>' : ''}</select></label>
          ${native ? `<input type="hidden" name="scopeId" value="${e(scope.id)}">` :
            `<p class="muted">For an editable scene, configure Blender and <a href="${base}/missions?agents=1#scope">allow Render for Blender Camera and Shots</a>.</p>`}
          <button type="submit" class="action" data-save>${e(keep)}</button>
          <p class="muted">Exports keep the model and movement. Your dialogue, recording and character notes stay in Studio.</p>
        </form>
      </section>
    </div>
    ${history.length ? `<section id="looks" class="cast-history"><h2>Saved designs</h2>
     ${history.map(item => `<a href="${path}?take=${e(item.id)}"${saved?.id === item.id ? ' aria-current="true"' : ''}>
       <strong>${e(castLabel(item.settings))}</strong>
       <span>${acting[item.settings.pose][0]} · ${item.settings.counts.triangles.toLocaleString('en-US')} triangles · GLB${item.scene_id ? ' + Blender' : ''}</span>
     </a>`).join('')}</section>` : ''}
    <script type="module" src="/cast/stage.mjs"></script>
  </div>`, 'studio');
}
