import {editions} from './play.mjs';

function scrubber(){
  return `<div class="rn-scrub">
    <button data-rn="prev" type="button" aria-label="Previous move">←</button>
    <input data-rn="at" type="range" aria-label="Replay through move" min="0" max="0" value="0" step="1">
    <button data-rn="next" type="button" aria-label="Next move">→</button>
    <output data-rn="count"></output>
  </div>
  <div data-rn="still" class="rn-still"></div>
  <div data-rn="observation" role="status"></div>`;
}
export function invitePanel(view,base,e){
  const {options,recent,game,id,briefLimit}=view;
  const group=crew=>options.filter(o=>!!o.crew===crew).map(o=>`<option value="${o.id}">${e(o.label)}</option>`).join('');
  const payload={game,options,briefLimit};
  return `<section id="direction-crew" data-rn-invite="${e(JSON.stringify(payload))}" class="rn" data-path="${base}/workspace/${id}">
    <h2>Review a move with the team</h2>
    <p data-rn="latest" class="rn-muted"></p>
    <button data-rn="pin" type="button" disabled>Hold this move</button>
    <fieldset data-rn="panel" hidden>
      <legend>Private playtest</legend>
      <p>Choose the last move to include. Later moves stay out of this replay.</p>
      ${scrubber()}
      <label>Who should look?
        <select data-rn="recipient"><optgroup label="One specialist">${group(false)}</optgroup><optgroup label="A connected team">${group(true)}</optgroup></select>
      </label>
      <div data-rn="crew"></div>
      <label>Your question <span> · Optional · 110 characters</span>
        <input data-rn="question" type="text" maxlength="110" autocomplete="off" placeholder="What could make this decision clearer?">
      </label>
      <h3>The brief they will read</h3>
      <p data-rn="brief" dir="auto"></p>
      <p data-rn="omitted"></p>
      <div data-rn="fixed">
        <label class="rn-pick"><input data-rn="keep" type="checkbox" checked>Keep these details fixed in the drafts</label>
        <div data-rn="fields"></div>
        <p class="rn-muted">Everyone on this assignment sees the fixed wording. Other suggestions still need your review.</p>
      </div>
      <p class="rn-muted">Includes the moves shown here, even a solution. Your previous brief, timer and chat stay out. The assignment keeps the full replay up to this move.</p>
      <div class="rn-row">
        <button type="button" data-rn="save">Save assignment →</button>
        <button type="button" data-rn="cancel">Cancel</button>
      </div>
      <p data-rn="notice" role="status"></p>
      <p class="rn-muted">Review the assignment before you start a mission. Saving sends nothing.</p>
    </fieldset>
    ${recent.length?`<details class="rn-recent"><summary>Recent reviews</summary>${recent.map(r=>
      `<p><a href="${base}/workspace/${r.assignment}/play-replay">Replay ${r.version} · ${e(options.find(o=>o.id===r.recipient)?.label??'Saved assignment')}</a></p>`).join('')}</details>`:''}
    <script type="module" src="/rule-lab/review-client.mjs"></script>
  </section>`;
}
export function assignmentLink(base,id,hasReplay){
  return hasReplay?`<div class="ws-line rn-assignment">
    <a class="ws-run" href="${base}/workspace/${id}/play-replay">Replay this playtest →</a>
    <span class="ws-caption">Step through the exact moves behind this request.</span>
  </div>`:'';
}
export function replayPage(view,base,e){
  const {id,version,original,source,brief,events,game}=view;
  const path=base+'/workspace/';
  return `<article class="rp-page">
    <nav><a href="${path+id}">← Assignment ${version}</a><a href="${path+source}/play-rules">Play version ${original} afresh →</a></nav>
    <section class="rn rn-replay" data-rn-replay="${e(JSON.stringify({events,game}))}">
      <h1>${editions[game.key][0]} · Replay</h1>
      <p class="rn-muted">Saved moves from version ${original}. You can inspect the result without changing the run. Elapsed time is separate.</p>
      ${scrubber()}
      <div class="rn-row">
        <button data-rn="play" type="button">Watch from start</button>
        <button data-rn="end" type="button">Last move</button>
      </div>
      <h3>Assignment brief</h3>
      <p data-rn="brief" dir="auto">${e(brief)}</p>
      <a href="${path+id}">Open assignment ${version} →</a>
      <script type="module" src="/rule-lab/review-client.mjs"></script>
    </section>
  </article>`;
}
