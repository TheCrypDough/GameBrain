import {sets,frames} from './plan.mjs';
import {lockLimit} from '../workspace/decisions.mjs';
import {studyPanel,variationPanel,previewSwitch,comparisonHistory} from '../workspace/study-page.mjs';

export function setLink(base,id,entry){
  const def=sets[entry.key];
  return `<div class="ws-line rl-entry">
    <a class="ws-run" href="${base}/workspace/${id}/exposure">${entry.saved?'Open the saved set':def.title} →</a>
    <span class="ws-caption">Set Lab · Rehearse in 3D, export a model and review the specialist’s instructions.</span>
  </div>`;
}

function control({name,label,min,max,options}){
  if(options)return `<label><span>${label}</span>
    <select data-set-field="${name}">${Object.entries(options).map(([value,text])=>`<option value="${value}">${text}</option>`).join('')}</select>
  </label>`;
  return `<div class="stl-dial"><label><span>${label}</span>
      <input data-set-field="${name}" type="number" inputmode="numeric" required autocomplete="off" step="1" min="${min}" max="${max}">
    </label><input type="range" aria-label="${label} slider" data-set-fader="${name}" min="${min}" max="${max}" step="1"></div>`;
}

function transport(key){
  if(key==='platefit')return `<div class="xs-export">
      <button type="button" data-rl="load">Choose local photo…</button>
      <input type="file" hidden data-rl="file" accept="image/png,image/jpeg,image/webp">
      <button type="button" data-rl="clear" disabled>Remove photo</button>
    </div>
    <small role="status" data-rl="source">Preview background · Use a PNG, JPEG or WebP you can edit.</small>
    <p class="rl-note">The image fills a centered 16:9 crop. Only the downloaded composite contains it. The file stays on this device.</p>`;
  const names=key==='lowmesh'?['Front','Side','Back']:['Left','Center','Reverse'];
  return `<div class="xs-rail">
      <button type="button" data-rl="play">Play</button>
      <button type="button" data-rl="back" aria-label="Previous frame">‹</button>
      <button type="button" data-rl="next" aria-label="Next frame">›</button>
      <output data-rl="time"></output>
    </div>
    <label class="xs-scrub"><input type="range" data-rl="seek" min="0" max="${frames-1}" step="1" value="0" aria-label="Frame"></label>
    <div class="xs-phases">${names.map((name,i)=>`<button type="button" data-stl-jump="${i*12}">${name}</button>`).join('')}</div>`;
}

function outlinePanel(){
  return `<details class="stl-diff" data-rl="measure">
    <summary>Compare outlines at 12 angles</summary>
    <p class="rl-note">Switch the inspection distance above. The lowest overlap shows where to look first.</p>
    <div class="stl-scan" data-rl="scan" hidden>
      <canvas width="480" height="540" data-rl="overlay" role="img"></canvas>
      <div>
        <strong data-rl="overlap"></strong>
        <p data-rl="inspect"></p>
        <div class="stl-key">
          <span>Shared</span><span>Near only</span><span>Far only</span>
        </div>
        <button type="button" data-rl="jump-scan"></button>
      </div>
    </div>
    <p data-rl="measure-note" role="status"></p>
    <small>Same camera, one sample per pixel in the 480 × 540 split view. Overlap counts the shared area divided by the area covered by either mesh. Color and lighting are excluded.</small>
  </details>`;
}

function previewExtras(key){
  if(key==='lowmesh')return `<label class="rl-check"><input type="checkbox" data-rl="far">Inspect at far distance</label>
    <label class="rl-check"><input type="checkbox" data-rl="ink">Silhouette</label>`;
  if(key==='futurekit')return `<label class="rl-check"><input type="checkbox" data-rl="dark">Check with signs off</label>`;
  return `<label class="rl-check"><input type="checkbox" data-rl="guides" checked>Show guides</label>`;
}

export function setPage(info,base,e){
  const {key,id,version,brief,saved,name}=info,def=sets[key];
  const back=base+'/workspace/'+id;
  const plate=key==='platefit',library=info.library&&!plate;
  return `<article class="rl xs stl" data-set-lab="${e(JSON.stringify({...info,lockLimit}))}" data-back="${back}" data-guide-choices>
    <header class="rl-header">
      <div><a href="${back}">← Assignment ${version}</a><span> / </span> Set Lab</div>
      <a href="#rl-send">Review handoff ↓</a>
    </header>
    <div class="rl-heading"><h1>${def.title}</h1><span>${e(name)}</span></div>
    <p>${def.help}</p>
    ${brief?`<details class="rl-brief"><summary>Your original brief</summary><p dir="auto">${e(brief)}</p></details>`:''}
    ${comparisonHistory(info,base,e)}
    <noscript>Enable JavaScript to edit the set on this device.</noscript>
    <fieldset id="rl-preview" tabindex="-1" class="rl-shell" data-rl="shell" disabled>
      <div class="stl-picture">
        <div class="stl-view">
          <div class="stl-glass">
          <div class="xs-monitor">
            <canvas width="960" height="540" role="img" data-rl="frame" aria-label="${def.title}"></canvas>
            <div data-rl="bad" role="status" hidden></div>
          </div>
          ${key==='lowmesh'?`<div class="stl-labels"><span>Near mesh</span><span>Far mesh</span></div>`:''}
          </div>
          <div class="stl-checks">
          ${previewSwitch()}
          <div class="stl-switches">${previewExtras(key)}</div>
          ${transport(key)}
          <div class="xs-readout">
            <p data-rl="caption"></p><p data-rl="cue"></p>
            <small data-rl="scale"></small>
          </div>
          <p data-rl="error" role="alert"></p>
          <div data-rl="ideas" class="stl-ideas"></div>
          ${key==='lowmesh'?outlinePanel():''}
          </div>
        </div>
      </div>
      <section class="rl-inputs">
        <div class="rl-row"><h2>${saved?'Saved set':'Shape the set'}</h2>
          <button type="button" class="xs-reset" data-rl="reset">${info.baseline?'Reset to original':saved?'Revert':'Reset'}</button></div>
        ${variationPanel(base)}
        <div class="rl-fields">${def.fields.map(control).join('')}</div>
      </section>
      <section class="stl-files">
        <h2>Take it into production</h2>
        <div class="xs-export">
          <button type="button" data-rl="glb">3D model${plate?'':' + camera move'} · GLB</button>
          <button type="button" data-rl="png">${plate?'Composite':'Frame'} PNG</button>
          ${plate?'':`<button type="button" data-rl="take">Take · .gbframes</button>`}
          ${library?'<button type="button" data-rl="keep">Save a project take</button>':''}
        </div>
        <small data-rl="progress" role="status"></small>
        ${library?`<p class="xs-kept" data-rl="kept" hidden>Project take saved. <a href="${base}/content/frames/animate" target="_blank" rel="noopener" data-rl="open">Open in Light Table ↗</a></p>`:''}
        <p class="rl-note">The GLB includes geometry, materials and a 16:9 camera. Set the lighting in your target application. ${plate?'The mask, floor shadow and photo appear only in the composite.':'Takes contain 48 frames at 24 fps. Use Light Table to make an MP4.'}</p>
        <p class="rl-note">${key==='lowmesh'?'Files use the chosen export mesh from the near view. The side-by-side and silhouette checks stay in this preview.':
          key==='vstage'?'Exports include the full extension without coverage guides. Confirm actual display latency and tracking on stage.':
          key==='futurekit'?'Exports use the Light menu setting. The temporary sign check only affects the preview.':
          'A single floor contact cannot recover the shape of hidden surfaces. Check the composite against your source.'}</p>
      </section>
      ${studyPanel(info,e,'Keep these details for the team')}
    </fieldset>
    <script type="module" src="/set-lab/client.mjs"></script>
  </article>`;
}
