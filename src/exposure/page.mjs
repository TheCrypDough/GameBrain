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
function pinnedDesk(base){
  if(!base)return '';
  return `<details class="xs-pins" data-art-pins="${base}/content/launch-clips/images/">
    <summary>From project Library<span data-art-pinned-count></span></summary>
    <div class="xs-buttons">
      <button type="button" data-art-reload>Refresh pictures</button>
      <a href="/studio/library?kind=image" target="_blank" rel="noopener">Open Library ↗</a>
    </div>
    <div data-art-picker hidden>
      <label>Find a pinned picture<input type="search" data-art-filter autocomplete="off" placeholder="Title or version"></label>
      <label>Preview a still<select data-art-versions></select></label>
      <canvas width="512" height="272" data-art-pinned role="img" aria-label="Selected project picture"></canvas>
      <div class="xs-buttons">
        <button type="button" disabled data-art-append>Add drawing</button>
        <button type="button" disabled hidden data-art-swap>Replace drawing</button>
      </div>
    </div>
    <small data-art-credit role="status"></small>
    <small>Still PNG or JPEG up to 4 MB and 16 megapixels. Replacing a drawing keeps its position and scale.
      The shot uses a copy. Check rights and keep credits for release.</small>
  </details>`;
}

function savedShots(base,title,e){
  if(!base)return '';
  return `<details class="xs-pins" data-art-shot-panel>
    <summary>Editable project shots</summary>
    <p>Keep every picture, phase and adjustment in this project. Two different timings save together.
      Earlier versions stay available. A project take for the Light table is a separate, flattened copy.</p>
    <label>Shot name<input type="text" maxlength="64" placeholder="${e(title)}" data-art-shot-name autocomplete="off"></label>
    <div class="xs-buttons"><button type="button" disabled data-art-save-shot>Save editable version in project</button></div>
    <small role="status" data-art-shot-status></small>
    <div data-art-shot-list hidden>
      <label>Saved versions for this animation style<select data-art-versions-shot></select></label>
      <div class="xs-buttons">
        <button type="button" disabled data-art-open-shot>Review saved shot</button>
        <button type="button" hidden data-art-more-shot>Load older versions</button>
      </div>
    </div>
    <small data-art-empty-shot hidden>No project versions yet. Add drawings to save the first one.</small>
    <button type="button" data-art-refresh-shot>Refresh versions</button>
  </details>`;
}

function artDesk(base,title,e){
  return `<details class="xs-art" data-art>
    <summary>Use your own artwork <span data-art-count></span></summary>
    <p>Set the timing with your own drawings, renders or photos. Add them in numbered order to the whole shot or a single phase. A phase takes priority. The backdrop fills the screen.</p>
    <label>Where to use the pictures<select data-art-track></select></label>
    <div class="xs-buttons">
      <input type="file" hidden accept="image/png,image/jpeg,image/webp" multiple data-art-image>
      <button type="button" data-art-add>Add pictures</button>
      <button type="button" data-art-replace hidden>Replace sequence</button>
    </div>
    <small>PNG, JPEG or WebP · up to 48 stills including the backdrop. Prepared images fit within 1280 pixels.</small>
    ${pinnedDesk(base)}
    <div data-art-tray hidden>
      <div class="xs-thumbs" data-art-thumbs role="group" aria-label="Pictures in this sequence"></div>
      <div class="xs-buttons">
        <button type="button" data-art-earlier>Move earlier</button>
        <button type="button" data-art-later>Move later</button>
        <button type="button" data-art-remove>Remove picture</button>
      </div>
      <details data-art-framing>
        <summary>Frame this picture</summary>
        <p>Drag to move this picture or use the values below. The overlay is for alignment only.</p>
        <div class="xs-registration">
          <canvas data-art-place width="480" height="270" role="img" aria-label="Selected picture and backdrop"></canvas>
        </div>
        <label class="rl-check"><input type="checkbox" data-art-ghost>Overlay previous picture</label>
        <div class="xs-adjust">
          <label>Across %<input type="number" min="-100" max="100" data-art-x></label>
          <label>Down %<input type="number" min="-100" max="100" data-art-y></label>
          <label>Zoom %<input type="number" min="25" max="400" data-art-zoom></label>
        </div>
        <button type="button" data-art-center>Reset framing</button>
      </details>
    </div>
    <label data-art-fit-label>Foreground sizing<select data-art-fit>
      <option value="contain">Fit the image</option><option value="cover">Fill and crop</option>
    </select></label>
    <p data-art-usage></p>
    <div data-rl="roll" class="xs-roll" hidden>
      <strong>Which drawings play?</strong>
      <p data-rl="coverage"></p>
      <div data-rl="jumps"></div>
      <small>Choose a phase to jump there. Each row shows up to three source drawings. The sheet and CSV list every exposure.</small>
    </div>
    <input type="file" hidden data-art-file accept=".gbshot">
    <div class="xs-buttons">
      <button type="button" data-art-write>Save editable shot</button>
      <button type="button" data-art-both hidden>Save both timings</button>
      <button type="button" data-art-read>Open shot</button>
    </div>
    ${savedShots(base,title,e)}
    <div data-art-review hidden>
      <strong>Replace pictures in this sheet?</strong>
      <div class="xs-samples" data-art-samples></div>
      <div class="xs-scrub">
        <button type="button" data-art-play-shot>Play preview</button>
        <input type="range" aria-label="Scrub saved timing" min="0" value="0" step="1" data-art-scrub>
      </div>
      <p data-art-preview></p>
      <div class="xs-buttons">
        <button type="button" data-art-only>Use pictures only</button>
        <button type="button" data-art-apply>Use pictures and timing</button>
        <button type="button" data-art-cancel>Cancel</button>
      </div>
    </div>
    <p role="status" data-art-message></p>
    <small>Pictures stay in this tab until you save or export them. An editable .gbshot includes all loaded pictures, even unused ones, framing and the active timing settings including text. Both A and B use the same pictures. Choose Save both timings to include both sets of controls and text. The team gets no pictures.</small>
  </details>`;
}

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
        ${info.baseline?.shot?`<div class="xs-delivery" data-rl="linked">
          <span role="status" data-rl="linked-state">Opening the private drawings…</span>
          <button type="button" data-rl="linked-retry" hidden>Retry drawings</button>
        </div>`:''}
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
        ${artDesk(info.library&&base,sheet.title,e)}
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
        <p class="rl-note xs-demo-help">${saved?'Adjust a copy. Your saved exposure sheet stays intact.':
          'The preview uses original stand-ins. Change the timing and compare the result.'}</p>
        <p class="rl-note xs-art-help">Both versions use your artwork. Timing controls set the holds. The team reviews the text and settings only. Save an editable shot to keep the pictures.</p>
        <div class="xs-delivery" data-rl="delivery" hidden>
          <strong data-rl="report-title"></strong>
          <p class="rl-note" data-rl="local-sources"></p>
          ${base?`<label class="rl-check"><input type="checkbox" data-rl="include">Include drawing counts in the saved assignment</label>
          <small>Only timing and the notes below are fixed for your team. Your editor settings are kept privately. An edit request has its own sharing choice.</small>`:''}
        </div>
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
