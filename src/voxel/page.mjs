import {crewPanel} from '../figure/crew-page.mjs';
import {options,tools,maxEdits} from './track.mjs';

function workshop({crew,saved},base,e){
  const field=key=>{
    const [label,list]=options[key];
    return `<label>${e(label)}<select data-vx-option="${key}">${list.map(v=>`<option>${e(v)}</option>`).join('')}</select></label>`;
  };
  return `<aside data-vx-edit>
    <section class="vx-edit">
      <div class="lv-row lv-between">
        <strong data-vx-position></strong>
        <button data-vx-seam>Find seam</button>
      </div>
      <div class="lv-row">
        <button data-vx-lower>Layer ↓</button><button data-vx-higher>Layer ↑</button><button data-vx-top>Surface</button>
      </div>
      <div class="vx-brush">
        <canvas data-vx-chip width="44" height="44" aria-hidden="true"></canvas>
        <label><span class="sr-only">Block material</span>
          <select data-vx-paint>${tools.map(key=>`<option value="${key}">${key[0].toUpperCase()+key.slice(1)}</option>`).join('')}</select>
        </label>
        <button data-vx-add>Add above</button>
      </div>
      <div class="lv-row">
        <button data-vx-dye>Repaint</button>
        <button data-vx-cut>Remove</button>
        <button data-vx-restore>Restore</button>
      </div>
      <div class="lv-row">
        <button data-vx-undo disabled>Undo</button>
        <button data-vx-redo disabled>Redo</button>
        <span data-vx-count></span>
      </div>
      <p class="ac-hint">Select a block in the view. Use arrows to move, Page Up and Down to choose a layer, Enter to paint and Delete to dig. Keep up to ${maxEdits} changes.</p>
    </section>
    <details open>
      <summary>Landscape &amp; movement</summary>
      <div class="ac-fields">${Object.keys(options).map(field).join('')}</div>
      <p class="ac-hint">Block edits keep their coordinates even when the land changes. Restore a block to reveal the new terrain.</p>
    </details>
    ${crewPanel(crew,saved,base,e,{object:'island',back:'See island'})}
    ${crew&&!crew.runs.length?`<a href="${base}/workspace/${crew.id}#team-work">Check the crew’s proposals →</a>`:''}
  </aside>`;
}

export function islandPage(view,base,e,portable,files){
  return `<div class="vx" data-vx>
    <div class="vx-body">
      <section class="vx-stage" aria-label="Island view">
        <div class="lv-row lv-between">
          <div class="lv-row">
            ${portable?'':'<button class="ac-main" data-vx-play>Play level ▶</button><button data-vx-back hidden>Back to edit</button>'}
            <button data-vx-run>Watch route</button>
            <button data-vx-reset hidden>Restart</button>
          </div>
          <div class="lv-row vx-views">
            <button data-vx-left aria-label="Rotate view left">↶</button>
            <label><span class="sr-only">Island view</span><select data-vx-view>
              <option>Island</option><option>Close</option><option>Top</option><option>Map</option>
            </select></label>
            <button data-vx-right aria-label="Rotate view right">↷</button>
          </div>
        </div>
        <div class="vx-picture">
          <canvas width="1000" height="620" data-ac-canvas data-vx-picture tabindex="0" aria-label="Island in 3D. Use arrow keys or tap a block." aria-describedby="vx-how"></canvas>
          <canvas width="576" height="576" data-vx-map tabindex="0" aria-label="Island map. North is up. Tap a square or use arrow keys." aria-describedby="vx-how"></canvas>
        </div>
        <div class="lv-row lv-between vx-readout">
          <strong data-vx-note role="status"></strong>
          <span data-vx-stats></span>
        </div>
        <div data-vx-pads hidden>
          <div class="vx-arrows">${['↑','→','↓','←'].map((v,i)=>`<button data-vx-dir="${i}" aria-label="${['Up','Right','Down','Left'][i]}">${v}</button>`).join('')}</div>
          <button data-vx-jump aria-pressed="false">Jump</button>
          <button data-vx-hint>Next step</button>
          <button data-vx-recover>Return to light</button>
        </div>
        <p class="ac-hint" id="vx-how" data-vx-how></p>
        <p data-vx-warning hidden></p>
        ${portable?'':`<details data-vx-files>
          <summary>Move the island to another project</summary>
          <p>Use an island file to keep the terrain, block edits and movement together. Import replaces the draft and its crew credits. VOX keeps just the blocks.</p>
          <div class="lv-row">
            <button data-lv-export>Export island ↓</button><button data-lv-import>Import island</button>
            <input type="file" accept=".json,application/json" data-lv-file hidden>
            <button data-vx-vox>MagicaVoxel · VOX ↓</button>
          </div>
        </details>`}
        ${files}
      </section>
      ${portable?'':workshop(view,base,e)}
    </div>
  </div>`;
}
