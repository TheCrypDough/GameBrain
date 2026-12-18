// The controls run locally. None are fields in a mission or upload form.
const caption=`<div class="sp-layout">
  <div class="sp-settings">
    <label>Spoken caption<textarea data-caption dir="auto" maxlength="290" rows="3" autocomplete="off">Ne quittez pas la fréquence. Quelqu’un répond depuis le phare.</textarea></label>
    <label>Optional hint<textarea data-hint dir="auto" maxlength="290" rows="3" autocomplete="off">Follow the service path behind the lighthouse to find the spare receiver.</textarea></label>
    <div class="sp-options">
      <label>Screen<select data-device><option value="phone">Phone</option><option value="wide">Handheld</option></select></label>
      <label>Text size<select data-scale><option>100%</option><option>150%</option><option selected>200%</option></select></label>
    </div>
    <p>Keep the caption at the chosen size. If both texts cannot fit safely, wait to show the hint. Try opening the hint with a keyboard and check the beacon after closing it.</p>
  </div>
  <div class="sp-monitor">
    <div class="sp-view" data-display="phone" data-size="200%">
      <svg class="sp-shore" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><linearGradient id="sp-sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#172c43"/><stop offset=".68" stop-color="#aa8285"/><stop offset="1" stop-color="#23374f"/></linearGradient></defs>
        <rect width="400" height="400" fill="url(#sp-sky)"/>
        <circle cx="139" cy="135" r="28" fill="#ffd8af"/>
        <path fill="#42516a" d="M0 200 66 161 95 170 171 153 205 194 254 177 275 214 360 156 400 149V274H0Z"/>
        <path fill="#2d4058" d="M0 192 55 223 82 209 156 219 212 186 302 210 359 192 400 199V249H0Z"/>
        <path fill="#1c3447" d="M0 231H400V400H0Z"/>
        <path stroke="#fae0c9" stroke-opacity=".48" stroke-width="2" d="M120 236h48m-40 5h42m-44 7h20m-52 14h58m-33 12h12m-72 24h85m-31 14h36m-19 21h51m-41-31h18m39-28h32m65-12h81"/>
        <path fill="#101c29" d="M206 253 217 219 245 216 257 131H250V124H281V131H275L286 211 310 223 322 248 400 252V320L352 265Z"/>
        <path stroke="#101c29" stroke-width="5" d="M254 126v-20h24v20M266 106V90"/>
        <path fill="#101c29" d="m246 107 20-11 19 11Z"/>
        <path fill="#f1caa5" d="m257 131 7 1-6 80-11 3Z"/>
        <path class="sp-light" fill="#ffe496" d="M257 109h18v14h-18Z"/>
        <path class="sp-beam" fill="#ffeab3" opacity=".5" d="M267 110 0 50v94l267-25Z"/>
      </svg>
      <div class="sp-text sp-optional" data-map dir="auto"></div>
      <div class="sp-text sp-spoken" data-words dir="auto"></div>
    </div>
    <div class="row">
      <button type="button" class="quiet" data-dialogue>End speech</button>
      <button type="button" class="quiet" data-light aria-pressed="false">Beacon</button>
    </div>
    <details data-full><summary>Read full hint</summary><p dir="auto"></p></details>
    <p class="sp-status" role="status" data-room></p>
  </div>
</div>`;

function picture(side,name) {
  return `<fieldset class="sp-shot" data-still="${side}"><legend>Shot ${side}</legend>
    <label>Description<input data-title value="${name}" maxlength="72" autocomplete="off"></label>
    <label>Usable frames at 24 fps<input type="number" min="1" max="999999" step="1" placeholder="Unknown" data-available></label>
    <label>Optional still<input data-image type="file" accept="image/png,image/jpeg,image/webp"></label>
    <div data-crop hidden>
      <label>Crop position<input type="range" min="0" max="100" value="50" data-pan></label>
      <button class="quiet" type="button" data-drop>Remove still</button>
    </div>
    <p class="muted" data-image-state role="status"></p>
  </fieldset>`;
}

const trailer=`<div class="sp-layout sp-trailer">
  <div class="sp-monitor">
    <div class="sp-frame">
      <canvas width="360" height="640" aria-label="Portrait framing preview"></canvas>
      <span class="sp-card" data-label></span>
    </div>
    <p class="sp-legend" data-legend dir="auto" hidden></p>
    <div class="sp-time"><span data-shot></span><span data-clock></span></div>
    <label>Preview frame<input type="range" min="0" value="0" max="143" data-scrub></label>
    <div class="row">
      <button class="action" type="button" data-play>Play cut</button>
      <button class="quiet" type="button" data-join>Go to cut</button>
    </div>
    <label>Cut at frame <output data-mark></output><input type="range" min="1" max="143" value="58" data-split></label>
    <div class="row">
      <button class="quiet" type="button" data-save>Hold timing</button>
      <button class="quiet" type="button" data-swap hidden>Switch timing</button>
    </div>
    <p class="sp-status" role="status" data-room></p>
    <p class="sp-inventory" role="status" data-inventory></p>
    <button type="button" class="quiet" hidden data-fit>Fit the cut</button>
  </div>
  <div class="sp-settings">
    <div class="sp-options">
      <label>Seconds<input type="number" min="2" max="60" step="1" data-duration value="6"></label>
      <label>Opens on<select data-order><option value="A">Shot A</option><option value="B">Shot B</option></select></label>
    </div>
    <p>Enter both usable lengths to check the edit at normal speed. Leave both blank for a timing sketch. The mockup uses stills.</p>
    <div class="sp-sources">${picture('A','An empty radio chair')}${picture('B','A light across the water')}</div>
    <p>Only choose stills you have permission to use. Preview a JPEG, PNG or WebP here, up to 8 MiB and 24 megapixels each. Neither image goes into the question.</p>
  </div>
</div>`;

export function screenExercise(role) {
  if(role==='trailer-and-shorts-producer')return 'cut';
  if(role==='menu-and-hud-specialist')return 'text';
}

export function screenPractice(role) {
  const kind=screenExercise(role);
  if(!kind)return '';
  const clip=kind==='cut';
  return `<details hidden class="panel sp-bench" data-screen="${kind}">
    <summary>${clip?'Rehearse a two-shot vertical cut':'Test captions against an optional hint'}</summary>
    <p class="muted">${clip?'A silent 9:16 mockup at 24 fps. Check motion and source length in the real edit.':'A layout exercise with sample text. The width follows the available space.'} Changes stay on this page.</p>
    ${clip?trailer:caption}
    <div class="row sp-bottom"><button type="button" class="quiet" data-prepare hidden>Draft a question</button>
      <button type="button" class="quiet" data-reset>Reset example</button></div>
    <p class="muted" data-notice role="status"></p>
  </details>`;
}
