import {titleTeamPanel} from './lettering-review.mjs';
import {motions,paces} from './lettering-motion.mjs';
import {faces} from './lettering.mjs';

export function titlePicker(content,pins,selected,e){
  return `<article class="dt-desk bs-watch" data-title-open>
    <a class="back" href="${content}">← Content Studio</a>
    <div class="bt-source">
      <h1>Titles and captions</h1>
      <p>Time the words to your picture. Edit here on this device, then save a movie or an editable ZIP.</p>
      ${pins.length?`<section data-title-project>
        <label>From this project<select data-title-versions aria-describedby="bt-pinned">
          ${pins.map(pin=>`<option value="${e(pin.version_id)}"${selected===pin.version_id?' selected':''}>${e(pin.title)} · ${e(pin.label)} · ${(pin.size/1048576).toFixed(1)} MiB · ${e(pin.version_id.slice(0,8))}</option>`).join('')}
        </select></label>
        <p id="bt-pinned">Choose a pinned MP4 up to 30 seconds. Any words already printed on the picture will stay.</p>
        <button type="button" class="quiet" data-title-fetch>Open pinned shot</button>
      </section>`:''}
      <section data-title-source>
        <label>Start with an MP4<input type="file" accept=".mp4,video/mp4" aria-describedby="bt-source-limit"></label>
        <p id="bt-source-limit">Up to 30 seconds and 96 MiB · H.264 with optional AAC sound</p>
        <details><summary>Which movies fit?</summary>
          <p>Choose a clip at a steady 24, 25, 30, 48, 50 or 60 fps. Use even dimensions from 64 px up to 4K with the picture already upright.</p>
          <p>For longer footage, try a short section in <strong>Edit in Bloodshot → Render preview → Titles and captions</strong> on a Studio cut.</p>
        </details>
      </section>
      <section data-title-picker>
        <label>Open title ZIP<input type="file" accept=".zip,application/zip" aria-describedby="bt-source-zip"></label>
        <p id="bt-source-zip">Continue with the original picture, sound, words and timing.</p>
        <button type="button" class="quiet" hidden data-title-cancel>Cancel</button>
        <p role="status"></p>
        <button type="button" class="action" data-title-resume hidden>Resume titles</button>
      </section>
    </div>
    ${letteringPanel(false,true)}
    <script type="module" src="/bloodshot/lettering-resume.mjs"></script>
  </article>`;
}

function cutPanel(){
  return `<details class="bt-team" data-bt-cut>
    <summary>Subtitle the full cut</summary>
    <p>Keep a separate edit. Replace captions inside this preview and keep every other moment. The picture and saved sound stay the same, even if you tried a different mix.</p>
    <button class="quiet" type="button" data-bt-compare>Review subtitle changes</button>
    <div data-bt-track-edit hidden>
      <p data-bt-range></p>
      <label>Original in this section<textarea data-bt-original dir="auto" rows="4" readonly></textarea></label>
      <label>Proposed on the cut clock<textarea data-bt-proposal dir="auto" rows="5" readonly></textarea></label>
      <label>New cut title<input data-bt-version type="text" maxlength="100" required></label>
      <div class="bt-pair">
        <label>Track label<input data-bt-label type="text" maxlength="80" required></label>
        <label>Language tag<input data-bt-language type="text" maxlength="35" required></label>
      </div>
      <p>Send the words, times and labels to this Studio. Movement, styling and marked areas stay on this device. Keep a title ZIP to edit those.</p>
      <button class="action" type="button" data-bt-create>Create subtitled cut</button>
    </div>
    <p role="status" data-bt-created></p>
    <a data-bt-copy href="#" target="_blank" rel="noopener" hidden>Open subtitled cut ↗</a>
  </details>`;
}

export function letteringPanel(saved,standalone=false,cut=false){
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
            <details class="bt-team" data-bt-import>
              <summary>Import SRT or VTT</summary>
              <p id="bt-file-help">Times start at the beginning of this preview. Choosing a file replaces its lines. Matching times keep your style, movement and marked areas. Undo restores the previous lines.</p>
              <label>Plain UTF-8 subtitles · up to 90 cues<input type="file" data-bt-subtitles accept=".srt,.vtt,text/vtt,application/x-subrip" aria-describedby="bt-file-help"></label>
            </details>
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
              <a target="_blank" rel="noopener" data-bt-open-take hidden>Log a take ↗</a>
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
          ${cut?cutPanel():''}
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
