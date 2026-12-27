import {randomUUID} from 'node:crypto';
import {armLabel} from './transition.mjs';
import {sceneNotes} from './notes-page.mjs';
import {publicScene} from './scene.mjs';
import {endFrame,fps} from './rehearsal.mjs';

export function transitionPage({project,base,transition},e){
  const {first,last,arm,link,discussion,current}=transition;
  const label=armLabel(arm),root='/studio/projects/'+project.id;
  const a=publicScene(first.scene,first.location),b=publicScene(last.scene,last.location);
  const notes=sceneNotes({base,project,take:first,transition:link,discussion},e);
  const pictures=[a,b].map((scene,i)=>scene.set||scene.style==='door'?
    `<canvas aria-hidden="true" data-shot="${i}" hidden></canvas>`:'').join('');
  const crew=`<div class="sl-actions">
    <a data-ask-transition href="${root}/canvas?studioWork=${link.subject}">Ask the crew about choice ${label} →</a>
    ${notes?'<a href="#transition-notes">Read notes</a>':''}
  </div><p class="st-help" data-reviewed-only hidden>Ask the crew opens the approved lines in another tab. Your edit stays here.</p>`;
  const editor=`<form method="post" action="${base}/${first.id}/transition" data-opening-form>
    <input type="hidden" name="via" value="${link.subject}">
    <input type="hidden" name="id" value="${randomUUID()}">
    <label>Try a new opening for ${e(b.title)}
      <textarea name="opening" dir="auto" rows="3" required maxlength="130">${e(b.opening)}</textarea>
    </label>
    <div class="st-switch" hidden data-line-picker role="group" aria-label="Compare openings">
      <button class="quiet" type="button" data-wording="approved" aria-pressed="true">Approved</button>
      <button class="quiet" type="button" data-wording="draft" aria-pressed="false">My line</button>
      <button class="quiet" type="button" data-undo-words hidden>Undo suggestion</button>
    </div>
    <p data-reading role="status"></p>
    <details data-opening-save>
      <summary>Keep my line</summary>
      <p>This creates take ${last.version+1} of ${e(b.title)}. Both original takes and saved players stay intact.
        Review the new take before using it in another build. This also affects other paths into this scene.</p>
      <button type="submit" class="action">Save my line as a proposal</button>
    </details>
    <p role="status" data-opening-feedback></p>
  </form>`;
  return `<div class="sl sp st" data-transition="${e(JSON.stringify({a,b,arm}))}">
    <nav>
      ${current?`<a href="${base}/${first.id}/paths">← What happens next?</a>`:''}
      <a href="${base}/${first.id}">${e(a.title)} · Take ${first.version}</a>
      <a href="${base}/${last.id}">${e(b.title)} · Take ${last.version}</a>
    </nav>
    <span class="sl-tag">Choice ${label} · ${a.film===arm?'Film and game':'Game'}</span>
    <h1>${e(a[arm])}</h1>
    <p class="sp-opening">${e(a[arm+'Value'])}</p>
    ${current?'':`<p role="status">You’re reading a previous transition. An approval or source changed. The notes here belong to the original pair.</p>`}
    <div class="st-work">
      <section aria-label="Replay the transition" data-transition-screen>
        <div class="st-picture">
          ${pictures}
          <span data-st-label>Last line · F${endFrame(a)-1}</span>
          <span data-st-card hidden>Text only</span>
          <div aria-live="polite" aria-atomic="true"><p data-st-line>${e(a[arm+'Later'])}</p><p data-st-clue hidden></p></div>
        </div>
        <div data-st-controls hidden>
          <input type="range" value="-1" min="-${a.payoff}" max="${b.reveal-1}" aria-label="Step across the transition" data-st-frame>
          <div class="st-switch">
            <button class="quiet" type="button" data-run-cut>Play cut</button>
            <button class="quiet" type="button" data-see="end">Last line</button>
            <button class="quiet" type="button" data-see="start">Opening</button>
            <button class="quiet" type="button" data-see="skip">After Skip</button>
          </div>
        </div>
        <p class="st-help">Silent · ${fps} fps · The new scene starts at F0. ${e(b.title)} gives you ${Number((b.reveal/fps).toFixed(2))} seconds to read the opening.</p>
        <details><summary>What if I skip both openings?</summary>
          <p>First choice · ${e(a.reminder)} ${e(a.clue)}</p>
          <p>Next choice · ${e(b.reminder)} ${e(b.clue)}</p>
          <p>Can you tell which part of the world changed without hearing the opening?</p>
        </details>
      </section>
      <section tabindex="-1" aria-label="Review the opening" class="st-paper">
        <p class="st-kicker">Last line</p><p class="st-prose">${e(a[arm+'Later'])}</p>
        <p class="st-kicker">Next opening</p><p class="st-prose" data-compare-opening>${e(b.opening)}</p>
        ${current?crew+editor:''}
      </section>
    </div>
    ${notes}
    ${current?`<details data-save-observation><summary>Record a private observation</summary>
      <form method="post" action="${root}/canvas"><input name="studioWork" type="hidden" value="${link.subject}">
        <input name="id" type="hidden" value="${randomUUID()}">
        <label>What carried over after choice ${label}?<textarea name="brief" rows="3" dir="auto" required maxlength="1800"></textarea></label>
        <p>Keep this with the exact action and both approved takes. This sends no question to the crew.</p>
        <button type="submit" class="quiet">Save on Canvas</button>
      </form></details>`:''}
  </div><script type="module" src="/story-lab/transition-client.mjs"></script>`;
}
