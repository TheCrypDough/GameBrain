import {channels,curves} from './poses.mjs';

export function posePanel(){
  const adjust=(from,to)=>channels.slice(from,to).map(([key,label,lo,hi,unit])=>
    `<label class="ac-range">
      <span>${label} <output data-pt-value="${key}">0${unit}</output></span>
      <input type="range" min="${lo}" max="${hi}" value="0" aria-label="${label}" data-pt-channel="${key}">
    </label>`).join('');
  return `<div id="ac-poses" data-ac-panel hidden>
    <div>
      <h2 data-pt-title>Pose keys</h2>
      <p class="ac-hint">Pause on a frame, then move a slider to add a key. Set one for the thought, a second for the action and a last one for rest.</p>
    </div>
    <div class="pt-starters">
      <p class="ac-note">Try a short sequence. Watch the eyes move before the shoulders.</p>
      <div class="ac-links">
        <button type="button" data-pt-phrase="glance">Glance left</button>
        <button type="button" data-pt-phrase="reach">Right hand up</button>
        <button type="button" data-pt-phrase="react">Startle</button>
      </div>
    </div>
    <div>
      <div class="ac-links pt-tools">
        <button type="button" class="ac-main" data-pt-add>Set key</button>
        <button type="button" data-pt-remove>Remove</button>
        <button type="button" data-pt-undo>Undo</button>
        <button type="button" data-pt-redo>Redo</button>
      </div>
      <div class="pt-track" role="group" aria-label="Jump to a pose"></div>
      <div class="ac-links pt-count">
        <span data-pt-count></span>
        <button type="button" data-pt-copy>Copy pose</button>
        <button type="button" data-pt-paste disabled>Paste</button>
      </div>
      <div data-pt-status role="status" class="ac-hint"></div>
    </div>
    <label>From this key to the next
      <select data-pt-ease>${Object.entries(curves).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select>
    </label>
    <div>
      <h3>Eyes &amp; head</h3>
      <p class="ac-hint">Left and right belong to the actor. Negative numbers turn the other way.</p>
    </div>
    <div class="ac-fields">${adjust(0,5)}</div>
    <h3>Shoulders &amp; arms</h3>
    <div class="ac-fields">${adjust(5)}</div>
    <div class="ac-links"><button type="button" data-pt-relax>Return to base here</button></div>
    <p class="ac-hint">The keys offset this action only. It loops to frame 1. Without a key there, it starts and ends on the base motion. A lone key at frame 1 holds through the action. Speed changes keep the order. Save a take to keep your keys.</p>
  </div>`;
}
