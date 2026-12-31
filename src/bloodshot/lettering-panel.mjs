import {faces} from './lettering.mjs';

export function letteringPanel(saved){
  return `<button class="quiet" type="button" data-watch-type>Titles and captions</button>
    <dialog class="bs-type" data-watch-letters aria-labelledby="bs-type-heading">
      <div class="bt-head">
        <h2 id="bs-type-heading">Titles and captions</h2>
        <button class="quiet" type="button" data-bt-close>Back to preview</button>
      </div>
      <div class="bt-grid">
        <div class="bt-stage">
          <video data-bt-video hidden playsinline preload="auto"></video>
          <canvas data-bt-picture aria-label="Lettering preview"></canvas>
          <canvas data-bt-track height="12" aria-hidden="true"></canvas>
          <input type="range" min="0" step="1" data-bt-frame aria-label="Preview frame">
          <div class="bt-row">
            <button type="button" class="action" data-bt-play>Play</button>
            <button type="button" class="quiet" data-bt-sound>Mute</button>
            <span data-bt-clock></span>
          </div>
          <p class="bt-note" data-bt-scope></p>
          <div class="bt-row">
            <button class="quiet" type="button" data-bt-new>Add at playhead</button>
            ${saved?'<button class="quiet" type="button" data-bt-bring>Use saved captions</button>':''}
            <button class="quiet" type="button" data-bt-undo hidden>Undo</button>
          </div>
          <p data-bt-status role="status"></p>
        </div>
        <div class="bt-edit">
          <label>Line to edit<select data-bt-pick></select></label>
          <fieldset data-bt-fields>
            <label>On-screen text<textarea data-bt-words rows="2" maxlength="180" placeholder="Type a title or two short lines"></textarea></label>
            <div class="bt-pair">
              <label>Style<select data-bt-style>${Object.entries(faces).map(([k,v])=>'<option value="'+k+'">'+v.name+'</option>').join('')}</select></label>
              <label>Position<select data-bt-place><option value="low">Bottom</option><option value="center">Middle</option><option value="high">Top</option></select></label>
            </div>
            <div class="bt-pair">
              <button class="quiet" type="button" data-bt-in>Start here</button>
              <button class="quiet" type="button" data-bt-out>End here</button>
            </div>
            <div class="bt-row"><span data-bt-length></span>
              <button type="button" class="quiet" data-bt-drop>Remove</button>
            </div>
            <p class="bt-note" data-bt-fit></p>
          </fieldset>
          <div class="bt-row">
            <button class="action" type="button" data-bt-render>Make captioned MP4</button>
            <button class="quiet" type="button" data-bt-cancel hidden>Cancel render</button>
            <a data-bt-ready hidden>Download MP4</a>
          </div>
          <progress data-bt-progress hidden aria-label="Printing text"></progress>
          <p role="status" data-bt-report></p>
          <div class="bt-row">
            <button type="button" class="quiet" data-bt-srt>Save SRT</button>
            <button type="button" class="quiet" data-bt-vtt>Save VTT</button>
          </div>
          <small>Changes stay in this tab. Files start at the first preview frame. The cut and its saved captions stay intact.</small>
        </div>
      </div>
    </dialog>`;
}
