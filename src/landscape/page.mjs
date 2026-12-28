import {randomUUID} from 'node:crypto';
import {landMenus} from './crew.mjs';
import {lockLimit} from '../workspace/decisions.mjs';
import {briefLimit} from '../workspace/suggest.mjs';
import {crewPanel} from '../figure/crew-page.mjs';
import {landGroups,landFields,originalLand,span,duration} from './plan.mjs';

function brief(base,e){
  return `<details class="ls-ask">
    <summary>Direct five specialists</summary>
    <form method="post" action="${base}/landscape" target="_blank" rel="noopener" data-ls-brief="${e(JSON.stringify(landMenus))}" data-limit="${lockLimit}">
      <input type="hidden" name="request" value="${randomUUID()}">
      <label>What should we see?<textarea required rows="3" maxlength="${briefLimit}" name="brief"
        placeholder="A storm clears over a pine forest. Catch breaking waves at sunrise."></textarea></label>
      <p>Terrain → Weather → Wind → Water → Foliage</p>
      <div class="ls-hints"></div>
      <details><summary>Keep exact settings · <span data-ls-kept>0</span> of ${lockLimit}</summary>
        ${landMenus.map(({key,label,options})=>`<label>${e(label)}
          <select name="keep-${key}"><option value="">Let the team decide</option>
            ${options.map(v=>`<option>${e(v)}</option>`).join('')}</select></label>`).join('')}
      </details>
      <p>Everyone receives the brief and fixed settings. Review the proposed handoffs before sending. Your current view stays here.</p>
      <button type="submit" class="action">Save and review crew ↗</button>
      <a href="${base}/workspace?job=habitat" target="_blank" rel="noopener">Customize assignments ↗</a>
    </form>
  </details>`;
}

export function landscapeContent({project,crew},e){
  const base='/studio/projects/'+e(project.id);
  const offers=crew?.runs.flatMap(run=>run.people.flatMap(person=>person.settings))??[];
  const field=key=>{
    const [title,values]=landFields[key];
    return `<label>${title}${values
      ?`<select data-land-key="${key}">${Object.entries(values).map(([id,name])=>
        `<option value="${id}"${id===originalLand[key]?' selected':''}>${name}</option>`).join('')}</select>`
      :`<span class="ls-seed"><input type="number" inputmode="numeric" min="0" max="2147483647" step="1" value="${originalLand.seed}" data-land-key="seed" required>
          <button type="button" class="quiet" data-ls-vary>Shuffle</button></span>`}</label>`;
  };
  return `<section class="ls" inert data-landscape="${e(JSON.stringify(offers))}" data-project="${base}">
    <div class="ls-head">
      <div><a class="back" href="${base}/content">← Content Studio</a>
        <h1>Landscape</h1></div>
      <div class="ls-actions">
        <input hidden type="file" accept=".json,application/json" data-ls-file>
        <button type="button" class="quiet" data-ls-open>Open recipe</button>
        <button type="button" class="action" data-ls-save>Save recipe</button>
      </div>
    </div>
    <div class="ls-grid">
      <div class="ls-main">
        <div class="ls-view">
          <canvas width="1152" height="648" tabindex="0" data-ls-screen data-ac-canvas aria-label="Landscape view" aria-describedby="ls-help">3D landscape</canvas>
          <div class="ls-bug"><span data-ls-label></span> · ${span} m</div>
          <p data-ls-fallback hidden>3D needs WebGL 2. You can still edit and export the terrain and weather.</p>
        </div>
        <div class="ls-transport">
          <button type="button" class="quiet" data-ls-play>Play</button>
          <input type="range" aria-label="Weather time in seconds" min="0" max="${duration}" step=".01" value="0" data-ls-scrub>
          <span class="ls-time" data-ls-time>0.0 / ${duration} s</span>
        </div>
        <p class="ls-readout" data-ls-report></p>
        <div class="ls-actions" role="group" aria-label="Camera position">
          <button type="button" class="quiet" data-ls-view="vista" aria-pressed="true">Vista</button>
          <button type="button" class="quiet" data-ls-view="water" aria-pressed="false">Low</button>
          <button type="button" class="quiet" data-ls-view="survey" aria-pressed="false">Above</button>
          <button type="button" class="quiet" data-ls-still>Save frame</button>
        </div>
        <p class="muted" id="ls-help">Drag or use arrow keys to orbit. Pinch or press + / − to zoom. Above shows the export boundary.</p>
      </div>
      <div class="ls-desk">
        ${crew?`<div class="ac ls-crew">
          ${crewPanel(crew,null,base,e,{object:'landscape',back:'See landscape'})||
            `<p>Waiting for landscape directions. <a href="${base}/workspace/${crew.id}">Review this workflow →</a></p>`}
          ${offers.length?'<p class="ac-hint">Recipe files contain settings and a camera position. Credits stay here.</p>':''}
        </div>`:brief(base,e)}
        <div class="ls-tabs" role="group" aria-label="Edit landscape">
          ${landGroups.map(([name],i)=>`<button class="quiet" type="button" data-ls-tab="${name}" aria-controls="ls-${name}" aria-pressed="${i===0}">${name}</button>`).join('')}
        </div>
        ${landGroups.map(([name,keys],i)=>`<div id="ls-${name}" class="ls-inputs"${i?' hidden':''}>${keys.map(field).join('')}</div>`).join('')}
        <p class="ls-tip" data-ls-tip></p>
      </div>
    </div>
    <p data-ls-notice role="status">Your edits stay in this tab. Save a recipe to keep this world, camera and time.</p>
    <details class="ls-exports"><summary>Use the terrain and weather in another scene</summary>
      <p data-ls-dim></p>
      <div class="ls-actions">
        <button type="button" class="quiet" data-ls-height>16-bit heightmap</button>
        <button type="button" class="quiet" data-ls-weather>Weather timeline</button>
        <a href="${base}/content/environment">Weather and water →</a>
        <a href="${base}/content/terrain?source=procedural">Geographic terrain →</a>
      </div>
      <p class="muted">The PNG stores elevation. The timeline stores wind, current, waves, visibility and rain for Weather and water. The distant scenery, sky colors, camera and shading belong to this preview.</p>
    </details>
  </section><script type="module" src="/landscape/client.mjs"></script>`;
}
