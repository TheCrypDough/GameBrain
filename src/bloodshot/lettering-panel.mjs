import {titleTeamPanel} from './lettering-review.mjs';
import {motions,paces} from './lettering-motion.mjs';
import {faces} from './lettering.mjs';

export function titlePicker(content){
  return `<article class="dt-desk bs-watch" data-title-open>
    <a class="back" href="${content}">← Content Studio</a>
    <section data-title-picker>
      <h1>Open a title project</h1>
      <p>Choose the original GameBrain ZIP. Your preview opens here with its sound, text and timing. The ZIP stays on this device. You can choose to pin a finished movie to the project.</p>
      <label>Editable title ZIP<input type="file" accept=".zip,application/zip"></label>
      <button type="button" class="quiet" hidden data-title-cancel>Cancel</button>
      <p role="status"></p>
      <button type="button" class="action" data-title-resume hidden>Resume titles</button>
      <p>To start one, render a preview in Bloodshot and open <strong>Titles and captions</strong>. Write your first line and choose <strong>Prepare title ZIP</strong>.</p>
    </section>
    ${letteringPanel(false,true)}
    <script type="module" src="/bloodshot/lettering-resume.mjs"></script>
  </article>`;
}

export function letteringPanel(saved,standalone=false){
  return `${standalone?'':'<button class="quiet" type="button" data-watch-type>Titles and captions</button>'}
    <dialog class="bs-type" data-watch-letters aria-labelledby="bs-type-heading">
      <div class="bt-head">
        <h2 id="bs-type-heading">Titles and captions</h2>
        <button class="quiet" type="button" data-bt-close aria-label="${standalone?'Back to project':'Back to preview'}">Back<span>${standalone?' to project':' to preview'}</span></button>
      </div>
      <div class="bt-grid">
        <div class="bt-stage">
          <video data-bt-video hidden playsinline preload="auto"></video>
          <div class="bt-monitor">
            <span class="bt-trial" data-bt-trial hidden></span>
            <canvas data-bt-picture aria-label="Lettering preview"></canvas>
            <canvas data-bt-track height="12" aria-hidden="true"></canvas>
            <div class="bt-step" data-bt-step>
              <button type="button" class="quiet" data-bt-before aria-label="Previous frame">−1</button>
              <input type="range" min="0" step="1" data-bt-frame aria-label="Preview frame">
              <button type="button" class="quiet" data-bt-after aria-label="Next frame">+1</button>
            </div>
          </div>
          <div data-bt-drawing hidden>
            <p id="bt-mark-help" role="status" data-bt-corners></p>
            <button type="button" class="quiet" data-bt-stop-mark>Cancel marking</button>
          </div>
          <div data-bt-keys>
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
          </div>
          <p data-bt-status role="status"></p>
        </div>
        <div class="bt-edit" data-bt-edit>
          <label>Line to edit<select data-bt-pick></select></label>
          <fieldset data-bt-fields>
            <label>On-screen text<textarea data-bt-words rows="2" maxlength="180" placeholder="Type a title or two short lines"></textarea></label>
            <div class="bt-pair">
              <label>Style<select data-bt-style>${Object.entries(faces).map(([k,v])=>'<option value="'+k+'">'+v.name+'</option>').join('')}</select></label>
              <label>Position<select data-bt-place><option value="low">Bottom</option><option value="center">Middle</option><option value="high">Top</option></select></label>
            </div>
            <div class="bt-pair">
              <label>Movement<select data-bt-motion><option value="">Still</option>${Object.entries(motions).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
              <label data-bt-speed hidden>Pace<select data-bt-pace>${Object.entries(paces).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
              <button class="quiet" type="button" data-bt-replay>Replay line</button>
              <button class="quiet" type="button" data-bt-settle hidden>First still frame</button>
            </div>
            <div class="bt-pair bt-edges">
              <button class="quiet" type="button" data-bt-in>Start here</button>
              <button class="quiet" type="button" data-bt-out>End here</button>
            </div>
            <div class="bt-row"><span data-bt-length></span>
              <button type="button" class="quiet" data-bt-drop>Remove</button>
            </div>
            <p class="bt-note" data-bt-fit></p>
            <details class="bt-team bt-protect" data-bt-protect>
              <summary>Keep a detail visible</summary>
              <p>Mark the area a face, clue or moving character needs during this line. The box stays in your editable ZIP. It never goes to the team or onto the finished movie.</p>
              <div class="bt-row">
                <button type="button" class="quiet" data-bt-mark>Mark area</button>
                <button type="button" class="quiet" data-bt-unmark hidden>Clear box</button>
              </div>
              <p role="status" data-bt-protected></p>
              <button type="button" class="quiet" data-bt-avoid hidden></button>
            </details>
            ${titleTeamPanel()}
          </fieldset>
          <div class="bt-row">
            <button class="action" type="button" data-bt-render>Make captioned MP4</button>
            <button class="quiet" type="button" data-bt-cancel hidden>Cancel render</button>
            <a data-bt-ready hidden>Download MP4</a>
          </div>
          <progress data-bt-progress hidden aria-label="Printing text"></progress>
          <p role="status" data-bt-report></p>
          <details class="bt-team" data-bt-library hidden>
            <summary>Keep the captioned shot in Studio</summary>
            <p>Pin a copy of the finished MP4 with its visible text and any sound. Your Studio host gets that movie, shot title, timing and checksum. The clean preview, editable text and marked areas stay on this device.</p>
            <div data-bt-pin-fields>
              <label>Shot title<input data-bt-name type="text" maxlength="80" autocomplete="off" placeholder="Opening with titles"></label>
              <button type="button" class="action" data-bt-retain>Pin to Library</button>
            </div>
            <p role="status" data-bt-kept></p>
            <div class="bt-row">
              <a target="_blank" rel="noopener" data-bt-open-assembly hidden>Start a cut ↗</a>
              <a target="_blank" rel="noopener" data-bt-open-film hidden>Reframe ↗</a>
              <a target="_blank" rel="noopener" data-bt-open-play hidden>Follow a detail ↗</a>
              <a target="_blank" rel="noopener" data-bt-open-link hidden>Library ↗</a>
            </div>
          </details>
          <div class="bt-row">
            <button type="button" class="quiet" data-bt-srt>Save SRT</button>
            <button type="button" class="quiet" data-bt-vtt>Save VTT</button>
          </div>
          <small>Subtitle files start at the first preview frame.</small>
          <div class="bt-row">
            <button type="button" class="quiet" data-bt-pack>Prepare title ZIP</button>
            <button type="button" class="quiet" data-bt-stop hidden>Cancel ZIP</button>
            <a data-bt-archive hidden>Download title ZIP</a>
          </div>
          <p data-bt-kit-note role="status"></p>
          <small>Download to keep editing. Includes clean footage, sound and text. Make the MP4 first to include it too.</small>
        </div>
      </div>
    </dialog>`;
}
