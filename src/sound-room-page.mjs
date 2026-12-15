import { randomUUID } from 'node:crypto';
import { gamePinControls } from './cinematic-page.mjs';
import { timingOptions } from './sound-review.mjs';
import { e, layout, projectPath } from './studio-pages.mjs';

function outputs(base, path, take, render, games) {
  return `<div data-output="${take}"${take === 'A' ? '' : ' hidden'}>
    <div class="room-files">
      <a href="${base}/content/renders/${render.id}/preview" download="scene-${take}.mp4">Download film ${take} · MP4</a>
      <a href="${path}?take=${take}&amp;offline=1" download>Offline game ${take} · HTML</a>
    </div>
    <details><summary>Use ${take} in my project</summary>
      <p>To change just one scene, go back to the open editor tab and choose ${take === 'A' ? 'Keep A' : 'Use ' + take + ' in this scene'}.</p>
      ${games.length ? `<form method="post" action="${path}" target="_blank" rel="noopener">
        <input type="hidden" name="intent" value="pin"><input type="hidden" name="take" value="${take}">
        <input type="hidden" name="renderId" value="${render.id}">
        <input type="hidden" name="sha256" value="${e(render.preview.sha256)}"><input type="hidden" name="track" value="">
        ${gamePinControls(games, render)}
      </form>` : '<p>Save a compatible browser game to pin this opening to its Library.</p>'}
      ${render.revision_id ? `<a href="${base}/canvas?revision=${render.revision_id}">Open film on Canvas</a>` :
        `<form method="post" action="${base}/revisions" target="_blank" rel="noopener">
          <input type="hidden" name="destination" value="watch">
          <input type="hidden" name="filmRenderId" value="${render.id}">
          <input type="hidden" name="notes" value="Single rehearsal scene · take ${take}">
          <label>Film revision name<input name="label" required maxlength="80" value="${e(render.title.slice(0, 75))} · ${take}"></label>
          <button class="quiet">Save private film revision</button>
        </form>`}
    </details>
  </div>`;
}

function directionForm(evidence, scope, canRender) {
  return `<details data-direction hidden><summary>Direct a new take</summary>
    ${canRender && scope ? `<form data-direct data-request="${randomUUID()}" data-scope="${scope.id}">
      <label>Which came closer?<select name="favorite" required>
        <option value="">Choose a take</option><option value="A">A · Original</option>
        <option value="B">B · Alternative</option><option value="neither">Neither</option></select></label>
      <label>What did you notice?<textarea name="verdict" rows="3" maxlength="400"
        placeholder="I felt ready to move before the doors opened. Give me a little more time." required></textarea></label>
      <label>Start the sound<select name="direction">
        ${Object.entries(timingOptions(evidence)).map(([key, { label, frames }]) =>
          `<option value="${key}">${label} · ${frames.map(frame => (frame / 24).toFixed(2)).join(' / ')} s</option>`).join('')}
      </select></label>
      <p>The director and gameplay designer each propose a timing. The lead picks one. FFmpeg makes one private MP4 with the same picture. Your edit stays as it is.</p>
      <button class="action">${scope.mode === 'yolo' ? 'Make take C now' : 'Draft take C'}</button>
    </form>` : '<p>To make a third take, connect the local team and enable Plan and Render for this project.</p>'}
  </details>`;
}

export function soundRoomPage(project, path, evidence, renders, games, review, scope, canRender) {
  const base = projectPath(project.id);
  const { startsAtSeconds, picture, sound, seconds, editorSuggestion } = evidence;
  const takes = ['A', 'B'];
  const time = key => startsAtSeconds[key].toFixed(2);
  const delta = startsAtSeconds.B - startsAtSeconds.A;
  const change = `${sound} starts ${Math.abs(delta).toFixed(2)} s ${delta < 0 ? 'earlier' : 'later'} in B.`;
  return layout('From film to first move', `<div class="stage-heading">
    <a class="back" href="${base}">← ${e(project.title)}</a>
    <h1>From film to first move</h1></div>
    <div class="sound-room" data-project="${base}" data-review="${e(JSON.stringify(review))}">
      <section id="practice" tabindex="-1">
        <div class="room-bar">
          <div role="group" aria-label="Recording">${takes.map(key => `<button class="quiet" data-take="${key}"
            aria-pressed="${key === 'A'}">${key} · ${time(key)} s</button>`).join('')}
            <button class="quiet" data-take="C" aria-pressed="false" hidden>C</button></div>
          <div role="group" aria-label="Experience">
            <button class="quiet" data-mode="watch" aria-pressed="true">Watch</button>
            <button class="quiet" data-mode="play" aria-pressed="false">Play</button>
          </div>
        </div>
        <p class="room-hint" data-tip data-change="${e(change)}" role="status"></p>
        <a class="room-shortcut" href="#team" hidden></a>
        <div class="room-timing" hidden data-timing data-times="${e(JSON.stringify(startsAtSeconds))}" data-length="${seconds}">
          <span>Sound starts</span><div data-marks role="img"></div>
        </div>
        ${takes.map(key => `<video controls playsinline preload="metadata" aria-label="Film ${key}" data-film="${key}"
          src="${base}/content/renders/${renders[key].id}/preview"${key === 'A' ? '' : ' hidden'}></video>`).join('')}
        <div data-yard hidden></div>
        <div class="room-caption"><span>${e(picture)} · ${seconds} s · ${e(sound)}</span>
          <button data-restart class="quiet" hidden>Restart game</button></div>
        ${takes.map(key => outputs(base, path, key, renders[key], games)).join('')}
        <template data-candidate>${outputs(base, path, 'C', { id: '', title: '', preview: { sha256: '' } }, games)}</template>
      </section>
      <section class="room-team" id="team">
        <h2>Screening room</h2>
        <p class="room-meta">Private · Local team</p>
        <p class="room-brief">${e(evidence.beat)}</p>
        ${editorSuggestion ? `<details><summary>Editor’s original note</summary><p>${e(editorSuggestion)}</p></details>` : ''}
        <div data-thread hidden>
          <a data-earlier hidden>← Earlier discussion</a>
          <p data-sent></p>
          <ol data-responses></ol>
          <button type="button" class="action" data-approve hidden>Approve team review</button>
          <button type="button" class="action" data-try hidden>Try the lead’s check</button>
          <a data-mission target="_blank" rel="noopener">Mission details ↗</a>
          <button class="quiet" data-refresh hidden>Check replies</button>
        </div>
        <p role="status" data-state></p>
        ${directionForm(evidence, scope, canRender)}
        <details data-ask${review ? '' : ' open'}><summary>Ask the team</summary>
          ${scope ? `<form data-question data-request="${randomUUID()}" data-scope="${scope.id}">
            <p>Film Director → Gameplay Designer → Editorial Lead</p>
            <label>Your question<textarea name="question" required rows="3" maxlength="400">Which timing gives me a moment to think before my first move?</textarea></label>
            <div data-moves></div>
            <p class="muted">The team uses the scene plan, timings and your question to choose practice exercises. Only you see and hear the recordings.</p>
            <button class="action" data-yolo="${scope.mode === 'yolo'}">${scope.mode === 'yolo' ? 'Ask team now' : 'Draft team review'}</button>
          </form>` : `<p>Connect a local model and allow Plan for specialist conversations in <a href="${base}">project permissions</a>.</p>`}
        </details>
      </section>
    </div><script type="module" src="/sound-room.js"></script>`, 'studio');
}
