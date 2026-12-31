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
        <a data-watch-json>Save timing and markers</a>
        <p>Save before changing the mix or range. The JSON holds levels and markers in frames. The MP4 and project stay unchanged.</p>
      </section>
    </div>
  </details>`;
}
