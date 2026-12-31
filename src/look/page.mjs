import {controls,stops,techniques,worlds} from './profiles.mjs';
import {lightReview} from './light-review-page.mjs';
import {inspectionMode} from './guide-look.mjs';
import {colorDialog} from './color-page.mjs';
import {crewPanel} from '../figure/crew-page.mjs';
import {crewNotes} from './crew.mjs';
import {artDirection} from './route.mjs';
import {settingFields} from '../workspace/setting-fields.mjs';
import {lockLimit} from '../workspace/decisions.mjs';

function askArtists(path,e,id){
  const {menus}=artDirection;
  return `<details class="lk-ask" data-lk-ask>
    <summary>Brief the art team</summary>
    <form method="post" action="${path}/look?brief=1" data-lk-brief="${e(JSON.stringify(menus))}" data-limit="${lockLimit}">
      ${settingFields(menus,e,{prefix:'lk-',placeholder:'A little red buoy stays readable in blue fog. Try Anime with Garden shade.',
        steps:'Style → Palette → Shading → Light → Readability'})}
      <button type="button" data-lk-light>Add a light check</button>
      <button type="button" data-lk-colors>Add five colors to brief</button>
      <p>Only your words and fixed settings go into this brief. You can review the team before anyone starts.</p>
      <button type="submit" class="lk-use">Prepare art brief</button>
      <a target="_blank" rel="noopener" href="${path}/workspace?job=lookdev">Edit assignments ↗</a>
    </form>
  </details>
  <div data-lk-review${id?'':' hidden'}>
    <a data-lk-open target="_blank" rel="noopener"${id?` href="${path}/workspace/${e(id)}"`:''}>Review and send ↗</a>
    <button type="button" data-lk-return>Check for replies</button>
  </div>
  <p data-lk-request role="status"></p>`;
}

function artTeam(path,crew,from,e){
  const offers=crew?.runs.flatMap(run=>run.people.flatMap(p=>p.settings))??[];
  const context={workflow:crew?.id,offers,from,readings:crew?.readings};
  const inspection=person=>{
    const mode=inspectionMode(person.check);
    if(!mode)return '';
    const label={phone:'Phone size',mono:'Grayscale',clip:'Clipping',change:'Change',color:'Color'}[mode];
    return `<button type="button" data-light-review="${mode}" data-light-cue="${e(person.name+' · '+person.check)}">Try the check · ${label}</button>`;
  };
  return `<div class="lk-art" data-art="${e(JSON.stringify(context))}">
    <div class="lk-next">
      <a href="${path}/landscape" target="_blank" rel="noopener">Landscape ↗</a>
      <a href="${path}/film-stage" target="_blank" rel="noopener">Film stage ↗</a>
    </div>
    ${crew&&!offers.length?`<p>Waiting for the artists. <a href="${path}/workspace/${crew.id}">Review the workflow →</a></p>`:''}
    <div class="ac" data-artist-choices hidden>
      <p class="lk-accent" hidden data-collision>Set the style mix to zero or choose a different accent to try this style.</p>
      ${crewPanel(crew??{runs:[]},null,path,e,{object:'look',back:'See frame',persistent:true,inspection})}
    </div>
  </div>`;
}

export function lookContent({project,images,view,crew,from},e){
  const path='/studio/projects/'+project.id;
  const keys=Object.entries(techniques).map(([id,t])=>`<option value="${id}">${t.name}</option>`).join('');
  const swatches=stops.map((s,i)=>`<label><input type="color" data-swatch="${i}">${s}</label>`).join('');
  return `<div class="look" data-look-studio="${e(JSON.stringify(view))}" data-root="${path}/look" data-project="${path}">
    <div class="lk-heading">
      <div><a class="lk-back" href="${path}">← ${e(project.title)}</a> · <a class="lk-back" href="${path}/look/sheets">Design sheets</a> · <a class="lk-back" href="${path}/cels">Cel Studio</a><h1>Look Studio</h1></div>
      <div class="lk-switch">
        <button data-current title="Return to the project look"></button>
        <label>Versions<select data-versions aria-label="Saved looks"></select></label>
      </div>
    </div>
    <noscript>Enable JavaScript to compare looks and save a visual direction.</noscript>
    <div class="lk-grid">
      <div class="lk-monitor">
        <div class="lk-source">
          <select data-source aria-label="Preview source">
            <option value="">Light and material study</option>
            ${images.map(i=>`<option value="/studio/library/assets/${i.asset_id}/versions/${i.id}/preview">${e(i.title+' · '+i.label)}</option>`).join('')}
          </select>
          <button data-import>Open image or clip</button>
          <input type="file" hidden data-file accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime">
        </div>
        <div class="lk-stage">
          <canvas data-display tabindex="-1" data-ac-canvas width="960" height="540" aria-label="Look comparison"></canvas>
          <video data-clip muted playsinline hidden></video>
        </div>
        <label data-seek-row hidden>Choose a frame <output data-time></output><input type="range" data-seek min="0" max="0" step="0.01" value="0"></label>
        <div class="lk-motion" data-lk-motion hidden>
          <div class="lk-playbar">
            <button data-lk-play aria-pressed="false">Play look</button>
            <select data-lk-speed aria-label="Playback speed">
              <option value="0.25">¼ speed</option><option value="0.5">½ speed</option><option value="1" selected>1× speed</option>
            </select>
            <label><input type="checkbox" data-lk-loop> Loop</label>
          </div>
          <details data-lk-window><summary>Set loop points <span data-lk-region></span></summary>
            <div class="lk-actions">
              <button data-lk-in>Set start</button><button data-lk-out>Set end</button><button data-lk-clear-loop>Whole clip</button>
            </div>
            <p>Choose a frame, then set the start or end. Play muted. Pause for full preview detail.</p>
          </details>
          <button data-lx-export hidden>Export clip</button>
          <p role="status" data-lk-motion-note></p>
        </div>
        <div class="lk-wipe">
          <button data-before>Original</button>
          <input aria-label="Original on the left, treatment on the right" type="range" min="0" max="100" value="0" data-wipe>
          <button data-after>Graded</button>
        </div>
        <div class="lk-match"><p data-image-line></p><button type="button" data-light-review="color">Check light</button><button data-find-colors>Match a palette</button></div>
        <div class="lk-name">
          <input aria-label="Look name" maxlength="64" placeholder="Name your look" data-name>
          <button data-save>Save version</button><button class="lk-use" data-use>Use for project</button>
        </div>
        <p data-notice role="status"></p>
        <div class="lk-more">
          <details><summary>Export or import</summary>
            <div class="lk-actions">
              <button data-png>Graded PNG</button><button data-cube>Color LUT</button>
              <button data-recipe>Look file</button><button data-read>Import look</button>
              <input type="file" hidden data-recipe-file accept=".json,application/json">
            </div>
            <p>The PNG includes every effect at the preview size. The 33³ .cube file carries the display RGB grade. Ink, glow, grain and pixel size need the look file, which includes your written direction.</p>
          </details>
          <details><summary>Project settings</summary>
            <p>Use a look to make it available to this project’s crew. Existing art, conversations and releases stay as they are.</p>
            <button data-clear>Clear project look</button>
          </details>
        </div>
      </div>
      <div class="lk-edit">
        ${askArtists(path,e,crew?.id)}
        ${artTeam(path,crew,from,e)}
        <div class="lk-tabs" role="group" aria-label="Look controls">
          <button data-pane="technique" aria-pressed="true">Style</button>
          <button data-pane="grade" aria-pressed="false">Color</button>
          <button data-pane="brief" aria-pressed="false">Brief</button>
          <button data-pane="crew" aria-pressed="false">Crew</button>
        </div>
        <section data-panel="technique">
          <label>Technique<select data-primary>${keys}</select></label>
          <div class="lk-rail" aria-label="Technique previews">
            ${Object.entries(techniques).map(([id,t])=>`<button type="button" data-preset="${id}"><canvas width="144" height="81" aria-hidden="true"></canvas>${t.name}</button>`).join('')}
          </div>
          <label>World design<select data-world>${Object.entries(worlds).map(([id,[name]])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
          <div class="lk-mix">
            <label>Blend with<select data-accent>${keys}</select></label>
            <label>Mix <output data-percent></output><input type="range" data-mix min="0" max="50"></label>
          </div>
          <div class="lk-stops">${swatches}</div>
          <p class="lk-guide" data-shape></p>
          <p>Blend two approaches, then tune Color. Changing the mix resets the palette and grade. World design guides the crew.</p>
        </section>
        <section data-panel="grade" hidden>
          <div class="lk-controls">${Object.entries(controls).map(([id,[label,min,max]])=>
            `<label>${label} <output data-value="${id}"></output><input data-grade="${id}" type="range" min="${min}" max="${max}"></label>`).join('')}
          </div>
          <button data-reset>Reset color to style</button>
        </section>
        <section data-panel="brief" hidden>
          <label>Your direction<textarea data-direction rows="3" maxlength="480" placeholder="What should the audience notice first?"></textarea></label>
          <label>Avoid<textarea data-avoid rows="2" maxlength="240" placeholder="Details that would break the illusion"></textarea></label>
          <div data-plan></div>
          <details><summary>Artwork prompt</summary>
            <textarea aria-label="Artwork prompt" data-prompt rows="7" readonly></textarea>
            <button data-copy>Copy direction</button>
          </details>
          <p><a data-generate href="${path}/art-direction/generate">Generate artwork</a> · <a href="${path}/team">Meet the crew</a></p>
        </section>
        <section data-panel="crew" hidden data-crafts="${e(JSON.stringify(crewNotes()))}">
          <label>What should we make?<select data-production><option value="">Suggested crew</option></select></label>
          <h2 data-crew-title></h2>
          <p data-crew-note></p>
          <button data-save-crew>Save this version</button>
          <a class="action" data-handoff hidden>Discuss in Canvas →</a>
          <nav class="lk-artists" data-artists aria-label="Specialists for this look"></nav>
          <details class="lk-all" data-all-assignments>
            <summary data-team-count>All assignments</summary>
            <ol class="lk-people" data-crew-seats></ol>
          </details>
          <strong>Check together</strong>
          <p data-test></p>
          <button data-sheet>Download crew sheet</button>
          <p>Includes your notes, the palette and proposed assignments. Opens offline for printing.</p>
        </section>
      </div>
    </div>
    ${lightReview()}
    ${colorDialog()}
    <dialog data-lx-box class="lk-export" aria-labelledby="lk-export-title">
      <h2 id="lk-export-title">Export graded clip</h2>
      <strong data-lx-range></strong>
      <p>The marked section plays once at normal speed. The whole frame uses your current grade, without the comparison line.</p>
      <div class="lk-actions">
        <label>Format
          <select data-lx-format>
            <option value="auto">Automatic · MP4 or WebM</option>
            <option value="mp4">MP4 · H.264</option>
            <option value="webm">WebM · VP9 or VP8</option>
          </select>
        </label>
        <label class="lk-audio"><input type="checkbox" data-lx-audio> Include original sound</label>
      </div>
      <p>Up to 30 seconds and 1,800 frames, at most 1,920 pixels on the long side. Everything renders on this device.</p>
      <progress data-lx-progress hidden max="100" value="0" aria-label="Rendering clip"></progress>
      <video data-lx-result playsinline controls hidden aria-label="Export preview"></video>
      <p role="status" data-lx-status></p>
      <div class="lk-actions">
        <a data-lx-link hidden download></a>
        <button class="lk-use" data-lx-render>Render clip</button>
        <button data-lx-cancel hidden>Cancel render</button>
        <button data-lx-close>Close</button>
      </div>
    </dialog>
    <p class="lk-footer">The preview changes color and texture. The brief covers shape, lighting and animation. Local images and video frames stay on this device.</p>
    </div><script type="module" src="/look/client.mjs"></script>`;
}

export function artworkDirection(current,e){
  return current?`<aside class="lk-art" data-saved-look="${e(JSON.stringify(current.look))}">
    <strong>${e(current.look.name)} · v${current.version}</strong>
    <span>Review the visual direction before adding it to a prompt.</span>
    <a href="../look">Open Look Studio</a></aside><script type="module" src="/look/artwork.mjs"></script>`:'';
}
