import {stops} from './profiles.mjs';
import {routes} from './frame-colors.mjs';

export function colorDialog(){
  return `<dialog class="lk-pick" data-palette-dialog aria-labelledby="lp-title">
    <header><h2 id="lp-title">Match a palette</h2>
      <button type="button" data-lp-cancel>Cancel</button>
    </header>
    <div class="lp-body">
      <div class="lp-actions">
        <button data-lp-other>Open reference image</button>
        <input type="file" accept="image/png,image/webp,image/jpeg" hidden data-lp-file>
        <button data-lp-source hidden>Use original frame</button>
        <span>On this device only</span>
      </div>
      <div class="lp-frames">
        <figure>
          <figcaption><strong data-lp-label>Original frame</strong><output data-lp-read></output></figcaption>
          <div class="lp-glass">
            <canvas data-lp-sample tabindex="0" role="button" aria-label="Pick color from reference" aria-describedby="lp-help"></canvas>
          </div>
        </figure>
        <figure>
          <figcaption><strong>On your frame</strong><button data-lp-compare aria-pressed="false">Show current look</button></figcaption>
          <div class="lp-glass"><canvas data-lp-result aria-label="Your frame with the chosen palette"></canvas></div>
        </figure>
      </div>
      <div class="lp-options">
        <div class="lp-ways" role="group" aria-label="Find colors">
          ${Object.entries(routes).map(([id,[label]])=>`<button type="button" aria-pressed="false" data-lp-route="${id}">${label}</button>`).join('')}
        </div>
        <p data-lp-reason></p>
      </div>
      <div class="lp-swatches" role="group" aria-label="Pick a color to replace">
        ${stops.map((name,i)=>`<button data-lp-stop="${i}" aria-pressed="false">
          <canvas width="200" height="18" aria-hidden="true"></canvas>
          <span>${name}</span><b></b><small hidden>Picked</small>
        </button>`).join('')}
      </div>
      <div class="lp-hints">
        <p id="lp-help">Choose a swatch and tap the reference to pick a color. Or use the arrow keys on the reference and press Enter.</p>
        <button type="button" data-lp-undo>Undo pick</button>
      </div>
      <p data-lp-note role="status"></p>
    </div>
    <footer>
      <label>Palette influence <output data-lp-level></output>
        <input type="range" min="0" max="100" data-lp-mix>
      </label>
      <button class="lk-use" data-lp-take>Try palette</button>
    </footer>
  </dialog>`;
}
