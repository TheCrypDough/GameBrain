import {detailPanel} from './detail-panel.mjs';
import {cueKinds} from './pulse.mjs';

export function previewPanel(frames,fps,sound=false){
  return `<details class="bs-watch" data-watch data-total="${frames}" data-fps="${fps}">
    <summary>Watch a Bloodshot preview</summary>
    <p>Hear the selected mix at speed. Studio renders a short MP4 on this host using the saved edit. Captions stay separate.</p>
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
    <label class="bs-listen"><input type="checkbox" data-watch-cues>Find sound cues in this preview</label>
    <button type="button" class="action" data-watch-render>Render preview</button>
    <button type="button" class="quiet" data-watch-cancel hidden>Cancel render</button>
    <p role="status" data-watch-status></p>
    <div data-watch-player hidden>
      <div data-watch-movie>
        <video data-watch-video controls playsinline preload="auto" aria-label="Bloodshot review movie"></video>
        <a data-watch-download>Save preview MP4</a>
        <p data-watch-analysis></p>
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
        <p>The ZIP includes this private MP4 and mix, Bloodshot markers, a Blender script and a Godot light.</p>
        <p>Save before changing the mix or range. The JSON holds levels and markers in frames. The MP4 and project stay unchanged.</p>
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
