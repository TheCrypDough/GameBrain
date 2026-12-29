import {sets} from '../set-lab/plan.mjs';
import {setLink,setPage} from '../set-lab/page.mjs';
import {sheets} from './sheets.mjs';
import {lockLimit} from '../workspace/decisions.mjs';
import {studyPanel,variationPanel,previewSwitch,comparisonHistory} from '../workspace/study-page.mjs';

export function exposureLink(base,id,entry){
  if(!entry)return '';
  if(Object.hasOwn(sets,entry.key))return setLink(base,id,entry);
  return `<div class="ws-line rl-entry">
    <a class="ws-run" href="${base}/workspace/${id}/exposure">${entry.saved?'Open the saved timing':sheets[entry.key].title} →</a>
    <span class="ws-caption">Exposure sheet · Play the motion and fix exact details before asking the team.</span>
  </div>`;
}

function control({name,label,length,min,max,options}){
  const input=options?`<select data-xs-field="${name}">${Object.entries(options)
    .map(([v,text])=>`<option value="${v}">${text}</option>`).join('')}</select>`:
    `<input data-xs-field="${name}" required autocomplete="off" ${length?`type="text" maxlength="${length}"`:
      `type="number" inputmode="numeric" min="${min}" max="${max}" step="1"`}>`;
  return `<label${length||options?' class="rl-wide"':''}><span>${label}</span>${input}</label>`;
}

export function exposurePage(info,base,e){
  if(Object.hasOwn(sets,info.key))return setPage(info,base,e);
  const back=base+'/workspace/'+info.id;
  return `<article class="rl xs" data-exposure="${e(JSON.stringify({...info,lockLimit}))}" data-back="${back}" data-guide-choices>
    <header class="rl-header"><div><a href="${back}">← Assignment ${info.version}</a><span> / </span>Exposure sheet</div>
      <a href="${back}/timing.html" download>Download blank offline editor ↓</a>
      <a href="#rl-send">Review handoff ↓</a>
    </header>
    ${motionDesk(info,base,e)}
    <script type="module" src="/exposure/client.mjs"></script>
  </article>`;
}

// The portable editor has no assignment, project links, team data or writer.
export function motionDesk(info,base,e){
  const {key,brief,name,saved}=info;
  const sheet=sheets[key];
  return `<div class="rl-heading"><h1>${sheet.title}</h1><span>${e(name)}</span></div>
    <p>${sheet.help}</p>
    ${brief?`<details class="rl-brief"><summary>Your original brief</summary><p dir="auto">${e(brief)}</p></details>`:''}
    ${comparisonHistory(info,base,e)}
    <noscript>Enable JavaScript to play and edit this shot on your device.</noscript>
    <fieldset id="rl-preview" tabindex="-1" class="rl-shell" data-rl="shell" disabled>
      <div class="xs-watch">
        <div class="xs-player">
        <div class="xs-monitor">
          <canvas width="960" height="540" role="img" aria-label="Motion study" data-rl="frame"></canvas>
          <div data-rl="bad" hidden>Adjust the controls to see this shot.</div>
        </div>
        ${previewSwitch()}
        <div class="xs-rail">
          <button type="button" data-rl="play">Play</button>
          <button type="button" data-rl="back" aria-label="Previous frame">‹</button>
          <button type="button" data-rl="next" aria-label="Next frame">›</button>
          <output data-rl="time"></output>
        </div>
        <label class="xs-scrub"><input type="range" data-rl="seek" min="0" step="1" value="0" aria-label="Frame"></label>
        <div class="xs-phases" data-rl="phases" role="group" aria-label="Jump to a phase"></div>
        <div class="xs-readout">
          <p data-rl="caption"></p><p data-rl="cue"></p>
          <small data-rl="scale"></small>
        </div>
        </div>
        <div class="xs-files">
        <details>
          <summary>Inspect the exposures</summary>
          <p class="rl-note">The first frame is zero. A held picture counts once even when it stays on screen for several frames.</p>
          <table><thead><tr><th>Phase</th><th>Frames</th><th>Hold</th><th>Picture</th></tr></thead>
            <tbody data-rl="list"></tbody></table>
        </details>
        <div class="xs-export">
          ${info.library?'<button type="button" data-rl="keep">Save a project take</button>':''}
          <button type="button" data-rl="take">Download .gbframes</button>
          <button type="button" data-rl="png">Frame PNG</button>
          <button type="button" data-rl="csv">Sheet CSV</button>
          ${key==='spritegrid'?`<button type="button" data-rl="strip">Sprite strip PNG</button>
            <button type="button" data-rl="atlas">Atlas JSON</button>`:''}
        </div>
        ${key==='spritegrid'?'<p class="rl-note">Use the transparent strip with the matching JSON for a game. The atlas records the pivot from the top left of each cell and the hold in frames.</p>':''}
        <small data-rl="progress" role="status"></small>
        ${info.library?`<p class="xs-kept" data-rl="kept" hidden>Project take saved. <a href="${base}/content/frames/animate" target="_blank" rel="noopener" data-rl="open">Open in Light Table ↗</a></p>`:''}
        <p class="rl-note">${info.library?'A project take saves these pictures and holds in your Library. The assignment is saved separately. ':''}Open a .gbframes file in ${base?`<a href="${base}/content/frames/animate" target="_blank" rel="noopener">Light Table ↗</a>`:'GameBrain’s Light Table'} to edit the poses, make an MP4 or use the motion in a game. The file includes rendered images and timing. Guides and project notes stay out.</p>
        </div>
      </div>
      <section class="rl-inputs">
        <div class="rl-row"><h2>${saved?'Saved timing':'Shape the shot'}</h2>
          <button type="button" class="xs-reset" data-rl="reset">${info.baseline?'Reset to original':saved?'Revert':'Reset'}</button></div>
        <p class="rl-note">${saved?'Adjust a copy. Your saved exposure sheet stays intact.':
          'The preview uses original stand-ins. Change the timing and compare the result.'}</p>
        ${variationPanel(base)}
        <div class="rl-fields">${sheet.fields.map(control).join('')}</div>
        <p data-rl="error" role="alert"></p>
        <div class="xs-port">
          <div class="xs-export">
            <button type="button" data-rl="motion">Save settings</button>
            <button type="button" data-rl="load">Open settings…</button>
            <input type="file" data-rl="file" accept=".gbmotion,.json" hidden>
          </div>
          <p class="rl-note">A .gbmotion file keeps this sheet’s controls, including any words you enter here. Open it on the same type of sheet in Studio or offline.</p>
          <div class="xs-compare" data-rl="compare" hidden>
            <strong>Changes to this draft</strong>
            <ul data-rl="changes"></ul>
            <div class="xs-export">
              <button type="button" data-rl="apply">Load these settings</button>
              <button type="button" data-rl="cancel">Keep my draft</button>
            </div>
          </div>
          <small data-rl="file-status" role="status"></small>
        </div>
      </section>
      ${base?studyPanel(info,e,'Keep these details for the team'):`<section class="xs-proposal">
        <h2>Notes for ${e(name)}</h2>
        <div data-rl="facts"></div>
        <p class="rl-note">Open your settings file in a matching Studio assignment to review the handoff. This offline editor runs no agents.</p>
      </section>`}
    </fieldset>`;
}
