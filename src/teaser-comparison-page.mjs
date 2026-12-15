import { randomUUID } from 'node:crypto';
import { invitation } from './first-play-page.mjs';
import { teaserQuestion } from './teaser-responses.mjs';
import { e, layout } from './studio-pages.mjs';

const seconds = ms => ms / 1000 + ' s';
function description(render) {
  const { startMs, endMs, framing, focus } = render.playableTeaser;
  return `${seconds(startMs)} – ${seconds(endMs)} · ${render.format} · ${framing === 'fit' ? 'full frame' : 'crop ' + focus + '%'}`;
}

export function comparePicker(path, renders, history) {
  const last = renders[0];
  const previous = renders.find(item => item.preview.sha256 !== last.preview.sha256);
  if (!previous) return '<p>Render a different trim of this scene to compare private viewer reactions.</p>';
  return `<form class="panel" action="${path}" method="post">
    <h3>Compare two teasers</h3>
    <div class="detail-grid">${[previous, last].map((picked, index) => `<label>Version ${index ? 'B' : 'A'}
      <select name="${index ? 'b' : 'a'}">${renders.map(render =>
        `<option value="${render.id}"${render === picked ? ' selected' : ''}>${e(render.title)} · ${description(render)}</option>`).join('')}</select>
    </label>`).join('')}</div>
    <button class="quiet" name="intent" value="compare">Compare teasers</button>
  </form>${history.length ? `<details><summary>Recent teaser reviews</summary>
    ${history.map(({ id, a, b, state }) => `<p><a href="${path}/compare/${a}/${b}?review=${id}">
      ${e(renders.find(item => item.id === a)?.title)} / ${e(renders.find(item => item.id === b)?.title)} · ${id.slice(0, 8)} · ${e(state)}</a></p>`).join('')}
  </details>` : ''}`;
}

function contrast({ a, b }) {
  const changes = [];
  const x = a.playableTeaser, y = b.playableTeaser;
  if (x.startMs !== y.startMs) changes.push('B starts ' + seconds(Math.abs(x.startMs - y.startMs)) + (x.startMs < y.startMs ? ' later' : ' earlier'));
  if (x.endMs !== y.endMs) changes.push('B ends ' + seconds(Math.abs(x.endMs - y.endMs)) + (x.endMs < y.endMs ? ' later' : ' earlier'));
  if (a.format !== b.format || x.framing !== y.framing || x.framing === 'fill' && x.focus !== y.focus) changes.push('Framing differs');
  if (!changes.length) return 'Both clips use the same edit settings.';
  return changes.join(' · ') + (changes.length > 1 ? '. Change one thing at a time to isolate its effect.' : '.');
}

function cutPanel(data, slot, choose) {
  const { base, room, renders, replies, active, review } = data;
  const render = renders[slot];
  const label = slot.toUpperCase();
  const slotField = `<input type="hidden" name="slot" value="${slot}">`;
  const selected = review?.teaserReview.snapshot[slot];
  const notes = selected ? [{ ...selected, ms: selected.markMs }] : replies[slot];
  return `<section class="panel" id="cut-${slot}">
    <h2>${label} · ${e(render.title)}</h2><p class="meta">${description(render)}</p>
    <video class="review-video" aria-label="Teaser ${label}" controls playsinline preload="metadata"
      src="${base}/content/renders/${render.id}/preview"></video>
    ${notes.map(note => `<div class="teaser-note">
      <button class="quiet" type="button" data-reaction="${note.ms}" data-muted="${Number(note.muted)}" hidden>Replay ${seconds(note.ms)} · ${note.muted ? 'Muted' : 'Sound on'}</button>
      <p class="prose">“${e(note.observation)}”</p>
      ${choose ? `<label><input type="radio" name="note_${slot}" form="ask-team" value="${note.id}" required> Share this note with the team</label>` : ''}
    </div>`).join('')}
    ${review ? '' : active[slot] ? invitation(active[slot], true, slotField) : `<form method="post">${slotField}
      <button class="action" name="intent" value="invite">Invite a viewer for ${label}</button></form>`}
    <a href="${room}#teaser-${render.id}">Return to ${label} for its pitch or download</a>
  </section>`;
}

function savedReview({ base, path, room, review, proposal, derived }) {
  const { snapshot } = review.teaserReview;
  return `<section class="panel">
    <div class="row"><h2>Starting with ${snapshot.startingCut.toUpperCase()}</h2>
    <a href="${base}/missions/${review.id}">Review mission · ${e(review.state)}</a></div>
    ${snapshot.a.muted !== snapshot.b.muted ? '<p class="cue-change">The viewers marked with different sound settings. Repeat under matching conditions before drawing conclusions.</p>' : ''}
    ${review.tasks.filter(task => task.run_state === 'completed').map(task =>
      `<p><strong>${e(task.specialist)}</strong> · ${e(task.answer)}</p>`).join('')}
    ${derived.map(render => `<p><a href="${room}/${render.id}/kit">Review kit for ${e(render.title)}</a> · ${description(render)}</p>`).join('')}
    <div class="row">${proposal ? `<a class="action" href="${room}?review=${review.id}">Preview proposed trim</a>` : ''}
      <a href="${path}">See all responses and invite again</a></div>
  </section>`;
}

export function teaserComparisonPage(data) {
  const { base, room, path, replies, active, scope, history, review } = data;
  const ready = replies.a.length && replies.b.length && !active.a && !active.b;
  const choose = !review && ready && scope;
  const mixed = [...replies.a, ...replies.b].some(note => note.muted) && [...replies.a, ...replies.b].some(note => !note.muted);
  return layout('Compare teasers', `<div class="teaser-room teaser-comparison first-desk">
    <a href="${room}#teasers">← Teaser room</a>
    <h1>Compare teasers</h1><p class="cue-change">${contrast(data.renders)}</p>
    ${review ? savedReview(data) : `<p>Send each 15-minute link privately to a different viewer. Each link opens one screening of one clip. Both viewers can leave without replying.</p>
      <p>After they mark a moment, each sees “${teaserQuestion}”</p>
      ${history.length ? `<details><summary>Previous reviews of this pair</summary>${history.map((item, i) =>
        `<p><a href="${path}?review=${item.id}">${i ? 'Earlier' : 'Latest'} · ${item.id.slice(0, 8)} · ${e(item.state)}</a></p>`).join('')}</details>` : ''}`}
    <div class="detail-grid feedback">${cutPanel(data, 'a', choose)}${cutPanel(data, 'b', choose)}</div>
    ${review ? '' : !ready ? '<p>Finish both screenings and collect at least one response per clip to ask the team. Only sent notes are saved.</p>'
    : !scope ? `<a href="${base}/missions?agents=1#scope">Configure a local model and allow Plan for Local specialist conversations</a>`
    : `<form class="panel" id="ask-team" method="post">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${scope.id}">
      <h2>What should we try next?</h2>
      ${mixed ? '<p>Check for different sound settings. Try matching them before you attribute a reaction to timing.</p>' : ''}
      <p>Choose one note per clip above. The Trailer and Shorts Producer and Marketing &amp; Audience Lead get those two notes, playback settings and trim details as text. Two reactions suggest a test. They cannot predict a winner.</p>
      <label>Which cut would you like to build on?
        <select name="startingCut" required><option value="">Choose a starting cut</option><option value="a">A</option><option value="b">B</option></select></label>
      <button name="intent" value="ask" class="action">${scope.mode === 'yolo' ? 'Ask both specialists now' : 'Draft a private review'}</button>
    </form>`}
    <script type="module" src="/first-play.js"></script>
    <script type="module" src="/scene-teaser.js"></script>
  </div>`, 'studio');
}
