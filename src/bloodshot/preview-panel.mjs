import {detailPanel} from './detail-panel.mjs';
import {letteringPanel} from './lettering-panel.mjs';
import {cueKinds} from './pulse.mjs';

export function previewPanel(frames,fps,sound=false,captions=false,cut=false){
  return `<details class="bs-watch" data-watch data-total="${frames}" data-fps="${fps}">
    <summary>Watch a Bloodshot preview</summary>
    <p>Hear the selected mix at speed. Studio renders a short MP4 on this host using the saved edit. Add titles or captions to a copy after rendering.</p>
    ${sound?'<label class="bs-listen"><input type="checkbox" data-watch-mix>Include separate sound tracks</label>':''}
    <div class="bs-window">
      <label>First frame<input type="number" min="0" step="1" max="${frames-1}" value="0" data-watch-first></label>
      <label>Length<select data-watch-length>
        <option value="3">3 seconds</option><option value="5">5 seconds</option>
        <option selected value="10">10 seconds</option><option value="30">30 seconds</option>
      </select></label>
    </div>
    <button type="button" class="quiet" data-watch-center>Center on playhead</button>
    <p data-watch-window></p>
    <label class="bs-listen"><input type="checkbox" data-watch-cues>Find sound cues in this preview and compare levels</label>
    <p data-watch-focus hidden></p>
    <button type="button" class="action" data-watch-render>Render preview</button>
    <button type="button" class="quiet" data-watch-cancel hidden>Cancel render</button>
    <p role="status" data-watch-status></p>
    <div data-watch-player hidden>
      <div data-watch-movie>
        <video data-watch-video controls playsinline preload="auto" aria-label="Bloodshot review movie"></video>
        <a data-watch-download>Save preview MP4</a>
        ${letteringPanel(captions,false,cut)}
        <p data-watch-analysis></p>
        <section data-watch-levels hidden aria-label="Compare the sound">
          <div class="bs-sound-row" data-watch-ab hidden>
            <button type="button" class="quiet" data-watch-original>A · Original</button>
            <button type="button" class="quiet" data-watch-variation>B · New mix</button>
          </div>
          <div data-watch-readout aria-live="polite"></div>
          <details data-watch-mixer>
            <summary>Balance the mix</summary>
            <p>LUFS describes average loudness here. A true peak near 0 dBTP leaves little room. Check both by ear at the same device volume.</p>
            <div data-watch-faders></div>
            <div class="bs-sound-row">
              <button class="action" type="button" data-watch-try-levels>Render mix B</button>
              <button class="quiet" type="button" data-watch-defaults>Reset to A</button>
              <button class="quiet" type="button" data-watch-stop-levels hidden>Cancel mix</button>
            </div>
            <p data-watch-level-status role="status"></p>
            <div data-watch-project hidden>
              <p>Download the full editable cut with B’s levels across every scene. Includes original files and unused footage. Check the rest of the film before sharing.</p>
              <button type="button" class="quiet" data-watch-save-b>Download mix B project</button>
            </div>
          </details>
        </section>
      </div>
      <section data-watch-map hidden aria-label="Time a sound cue">
        <div class="bs-sound-head"><strong>Sound cues</strong><span data-watch-time></span></div>
        <canvas data-watch-curve width="1200" height="136" aria-hidden="true"></canvas>
        <input data-watch-scrub type="range" min="0" step="1" aria-label="Frame in the mix">
        <div class="bs-sound-row">
          <button type="button" class="quiet" data-watch-earlier aria-label="Previous frame">−1</button>
          <button type="button" class="quiet" data-watch-later aria-label="Next frame">+1</button>
          <button type="button" class="quiet" data-watch-listen>Hear in context</button>
          <button type="button" class="quiet" data-watch-move>Go to frame in edit</button>
        </div>
        <p data-watch-hint></p>
        <div data-watch-rises class="bs-sound-row" role="group" aria-label="Suggested sound changes"></div>
        <div class="bs-sound-row">
          <label>Mark for<select data-watch-kind>
            ${Object.entries(cueKinds).map(([code,title])=>`<option value="${code}">${title}</option>`).join('')}
          </select></label>
          <button class="action" type="button" data-watch-add>Mark frame</button>
          <button class="quiet" type="button" data-watch-remove hidden>Remove</button>
        </div>
        <div data-watch-marks class="bs-sound-row" role="group" aria-label="Your markers"></div>
        <div role="status" data-watch-message></div>
        <div class="bs-sound-row">
          <button type="button" class="quiet" data-watch-action hidden>Make this frame playable</button>
        </div>
        <p data-watch-action-note></p>
        <div class="bs-sound-row">
          <a data-watch-json>Save timing and markers</a>
          <button type="button" class="quiet" data-watch-package disabled>Prepare timing project</button>
          <a data-watch-save-pack hidden>Download timing ZIP</a>
        </div>
        <div role="status" data-watch-pack-note></div>
        <p>Includes the private MP4, mix and timing for Bloodshot, Blender, Godot, Unreal and Unity.</p>
        <p>Markers follow you between A and B. Save them before changing the range or source tracks.</p>
      </section>
    </div>
    <div data-watch-place hidden>
      <h3>Where can the player act?</h3>
      <p>Tap a spot or move the ring with the arrow keys. Hold Shift for a single pixel. You can move it from frame to frame in the next step.</p>
      <canvas role="img" aria-label="Choose a location for the ring" tabindex="0" data-watch-aim></canvas>
      <div class="bs-sound-row">
        <label>Time to respond<select data-watch-duration>
          <option value="0.5">Half a second</option><option value="1" selected>One second</option>
          <option value="2">Two seconds</option><option value="3">Three seconds</option>
        </select></label>
        <button class="action" type="button" data-watch-create>Use this spot</button>
        <button class="quiet" type="button" data-watch-back>Back to preview</button>
      </div>
      <p role="status" data-watch-aim-note></p>
    </div>
    <template data-watch-template>${detailPanel(false,false)}</template>
    <div data-watch-existing hidden>
      <p data-watch-previous hidden>This draft keeps the picture, sound and timing of your earlier preview. Save it before starting another choice.</p>
      <button type="button" class="quiet" data-watch-undo>Start another choice</button>
      <div data-watch-discard hidden>
        <p>Discard this draft? Any saved versions stay in the project.</p>
        <button type="button" class="quiet" data-watch-stay>Keep editing</button>
        <button type="button" class="quiet" data-watch-another-choice>Discard draft</button>
      </div>
      <div data-watch-workshop></div>
    </div>
  </details>`;
}
