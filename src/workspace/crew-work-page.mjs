import {options} from './crew-work.mjs';

export function collaborationPage(crew,base,e){
  return `<section class="sc-desk cw-work" data-cw="${e(JSON.stringify(options(crew)))}">
    <a href="?crew=${crew.id}">← ${e(crew.title)}</a>
    <h1>Plan a collaboration</h1>
    <p>Select a workflow to see what each person will contribute and who needs their answer.</p>
    <p class="sc-brief" dir="auto">${e(crew.brief)}</p>
    <div class="cw-grid">
      <div class="cw-browse">
        <label>Find work<input data-cw-query autocomplete="off" type="search" placeholder="NPC, animation, release…"></label>
        <label>Feature a crew member<select data-cw-who><option value="">Anyone on this crew</option></select></label>
        <label class="cw-tick"><input type="checkbox" data-cw-only> Our crew covers every default role</label>
        <p data-cw-count role="status">Finding workflows…</p>
        <div class="cw-list" data-cw-results></div>
        <p class="ws-caption">We match the original assignments and respect exclusions in your brief. The same person can serve in several workflows.</p>
      </div>
      <div data-cw-detail class="cw-plan">
        <p data-cw-progress role="status"></p>
        <div data-cw-offer hidden>
          <div class="ws-line ws-between"><p class="ws-kicker" data-cw-group></p>
            <button type="button" data-cw-back>Browse</button></div>
          <h2 tabindex="-1" data-cw-title></h2>
          <p data-cw-goal></p>
          <label>Team lead<select data-cw-lead></select></label>
          <div data-cw-route>
          <p data-cw-duty class="ws-caption"></p>
          <div data-cw-steps></div>
          <p class="ws-caption">Check together</p>
          <p data-cw-test></p>
          <div class="cw-commit">
            <p data-cw-guests></p>
            <label class="cw-tick"><input data-cw-add type="checkbox"> Include these guests in this workflow only</label>
            <button type="button" data-cw-save class="ws-main" disabled>Save connected workflow</button>
            <p class="ws-caption">Review it in Workspace before sending work to anyone. The original crew keeps its individual assignments.</p>
          </div>
          </div>
        </div>
        <p data-cw-error role="alert"></p>
      </div>
    </div>
  </section>`;
}

export function connectedPlans(crew,links,base,e){
  return `<div class="cw-links">
    <a class="ws-main" href="?call=${crew.id}">Studio call →</a>
    <a class="ws-main" href="?connect=${crew.id}">Plan a collaboration →</a>
    <a class="ws-run" href="?desk=${crew.id}">Crew desk →</a>
    ${links.length?`<details open><summary>Recent collaborations</summary>
      ${links.map(({id,title,version})=>`<a href="${base}/workspace/${id}">v${version} · ${e(title)}</a>`).join('')}
    </details>`:'<p class="ws-caption">Choose a job that passes work between departments.</p>'}
  </div>`;
}
