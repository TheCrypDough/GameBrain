import {cueTypes} from './stage-cues.mjs';

const field=(id,label,min,max)=>`<label>${label}
  <input type="number" min="${min}" max="${max}" step="1" data-fs-cue-field="${id}">
</label>`;

export function cuePanel(voices,e,saved){
  return `<div data-fs-panel="cues" class="fs-sound" hidden>
    <div class="fs-title"><h2>Sound cues</h2><output data-fs-fx-count></output></div>
    ${saved?'<button data-fs-ask-cue>Ask the effects crew</button>':'<p>Save the scene to direct a cue with the crew.</p>'}
    <p>Park the picture on a frame. Choose a sound to start there, even if it runs across a cut.</p>
    <label>Sound
      <select data-fs-fx-kind>${Object.entries(cueTypes).map(([kind,[label]])=>
        `<option value="${kind}">${e(label)}</option>`).join('')}</select>
    </label>
    <div data-fs-fx-file hidden>
      <label>Pinned audio
        <select data-fs-fx-version><option value="">Choose a recording</option>${voices.map(({id,title,label})=>
          `<option value="${id}">${e(title)} · ${e(label)}</option>`).join('')}</select>
      </label>
      <p>Pin a WAV or MP3 you may use in the <a target="_blank" rel="noopener" href="/studio/library?kind=audio">Library ↗</a>.
        Up to two source files, 16 MiB each. The first minute is available.</p>
    </div>
    <div class="ac-save fs-actions">
      <button class="ac-main" data-fs-fx-add>Add here</button>
      <button data-fs-fx-replace hidden>Replace selected</button>
    </div>
    <div class="fs-bus" role="group" aria-label="Sound cue timeline" data-fs-fx-list></div>
    <div data-fs-fx-edit hidden>
      <div class="ac-save fs-actions">
        <button data-fs-fx-start>Move here</button>
        <button data-fs-fx-copy>Copy here</button>
        <button data-fs-fx-hear>Hear in mix</button>
      </div>
      <p data-fs-fx-status role="status"></p>
      <div class="fs-pair">
        ${field('at','First frame',1,576)}
        ${field('length','Length · frames',1,576)}
        ${field('volume','Volume · %',0,150)}
        <div data-fs-fx-trim hidden>${field('trim','Skip frames',0,1439)}</div>
        ${field('fadeIn','Fade in · frames',0,96)}
        ${field('fadeOut','Fade out · frames',0,96)}
      </div>
      <label class="fs-toggle" data-fs-fx-loop-row hidden><input type="checkbox" data-fs-fx-loop>Repeat the recording</label>
      <label class="fs-toggle"><input type="checkbox" data-fs-fx-duck>Lower under dialogue</label>
      <label class="fs-toggle"><input type="checkbox" data-fs-fx-muted>Mute in preview and export</label>
      <button data-fs-fx-delete>Remove cue</button>
    </div>
    <p data-fs-fx-hint>Try wind under a footstep. Leave a little silence before the step.</p>
  </div>`;
}
