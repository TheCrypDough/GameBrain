import {channels,curves} from './poses.mjs';

export function poseRequest(previous){
  if(!previous)return '<p class="ac-hint">Save a take to ask five specialists about an exact frame.</p>';
  return `<details class="ac-crew pt-ask" data-pt-ask>
    <summary>Ask the pose crew</summary>
    <p>Choose a frame on the saved action. The supervisor, movement director, facial animator, animator and rigger will propose settings you can compare.</p>
    <label>What should we see here?
      <textarea data-pt-question maxlength="420" rows="3" dir="auto" placeholder="She notices something to her left. Keep both hands quiet."></textarea>
    </label>
    <p class="ac-hint" data-pt-note></p>
    <p class="pt-share" data-pt-share dir="auto"></p>
    <p>Review the handoffs and message before authorizing. Studio adds only the frame settings shown here from your saved take.</p>
    <button type="button" data-pt-prepare disabled>Prepare crew request →</button>
    <p role="alert" data-pt-error></p>
    <a hidden data-pt-saved>Open saved take →</a>
  </details>`;
}

export function posePanel(previous){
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
    ${poseRequest(previous)}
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
