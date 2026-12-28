export const rangeHelp='Paint beacons, full walls or low fences. Use arrows and Enter to paint or Delete to erase. Hold Shift to inspect. The light area shows the starting view. Fire over low fences. Walk to the green portal after lighting every beacon.';

export function controls(control){
  return `<h2>Aim &amp; movement</h2>
    <div class="ac-fields">${['pace','fov','motion','turn','curve','recharge','reticle','feedback','comfort'].map(control).join('')}</div>
    <p data-lv-distance></p>
    <button data-lv-guide>Hide starting view</button>
    <p class="ac-hint">Pick Steady to keep a level camera. Precision gives the stick finer control near the center. A lower turn angle slows pointer movement. A low fence blocks walking and lets you aim over it.</p>`;
}

export function transport(portable){
  return `<div class="lv-game rg-game" data-lv-input hidden>
    <div class="lv-row lv-between">
      <strong data-lv-signal role="status"></strong>
      <span data-lv-stats></span>
    </div>
    ${portable?'':`<div class="lv-trial" data-lv-trial hidden>
      <label><span data-lv-tick></span>
        <input data-lv-seek type="range" min="0" value="0" step="1" aria-label="Practice run at simulation tick">
      </label>
      <button data-lv-take class="ac-main">Take over</button>
    </div>`}
    <div class="rg-pads" data-lv-padbar aria-label="Touch controls">
      <button type="button" data-rg-stick="walk" aria-label="Movement stick">Move</button>
      <button type="button" data-rg-pulse class="ac-main">Pulse</button>
      <button type="button" data-rg-stick="aim" aria-label="Aim stick">Aim</button>
    </div>
    <div class="lv-row">
      ${portable?'':'<button data-lv-back>Back to edit</button>'}
      <button data-lv-pause>Pause</button>
      <button data-lv-restart>Restart</button>
      <button data-rg-lock>Track mouse</button>
    </div>
    <p class="ac-hint" id="lv-keys">Light the orange beacons, then walk to the green exit. Move with WASD. Drag or use arrows to aim. Click or press Space to pulse. Hold Shift for finer aim. P pauses. Press Escape to release the mouse.</p>
    <details data-rg-options>
      <summary>Controls &amp; comfort</summary>
      <div class="lv-row">
        <label><input type="checkbox" data-rg-steady> Keep camera steady</label>
        <label><input type="checkbox" data-rg-invert> Invert aim</label>
        <label><input type="checkbox" data-rg-left> Swap sticks</label>
      </div>
      <label>Look speed <output data-rg-speed-label>100%</output>
        <input data-rg-speed type="range" min="25" max="175" step="5" value="100">
      </label>
      <p class="ac-hint">A connected standard gamepad uses both sticks and the right trigger. Change a key below, then press the new key. If two actions share a key, they swap. Escape cancels. These preferences last for this visit.</p>
      <div data-rg-bindings class="rg-bindings"></div>
      <div class="lv-row"><button data-rg-reset>Reset keys</button><span role="status" data-rg-note></span></div>
    </details>
  </div>`;
}
