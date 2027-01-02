import {props,paints,layouts,distances,gameRoles,responseTriggers,cueLengths} from './stage-dressing.mjs';

export function dressingPanel(options,story,e){
  return `<details class="fs-dressing" data-fs-dressing>
    <summary>Dress the set <span data-dress-count></span></summary>
    <p>Place a room or build one object at a time. The actors and camera stay where they are.</p>
    <details class="fs-set-note" data-dress-actions>
      <summary>Place both actions</summary>
      <p>Pick one object per side. Use matching pieces first and add any that are missing. Previous targets stay as obstacles. New targets with moving parts get a close-up unless they already have a cue.</p>
      ${['left','right'].map(side=>`<label>${side==='left'?'Left':'Right'} · ${story?`<bdi>${e(story.cues[side])}</bdi>`:'Destination'}
        <select data-dress-target-${side}><option value="">Choose an object</option>${options(props)}</select></label>`).join('')}
      <button type="button" data-dress-pair>Place and check paths</button>
      <p role="status" data-dress-placed></p>
      <button type="button" data-dress-try hidden>Try these actions</button>
    </details>
    <details class="fs-set-note" data-dress-text>
      <summary>Describe a set</summary>
      <p id="fs-set-help">Name an arrangement below to replace the set, or add and remove pieces. Use one instruction per sentence.</p>
      <label>Set direction<textarea data-dress-note rows="4" maxlength="420" dir="auto"
        aria-describedby="fs-set-help" placeholder="Dining room. Remove one chair. Add a red lamp on the right."></textarea></label>
      <p role="status" data-dress-reading></p>
      <button type="button" data-dress-apply disabled>Apply to set</button>
    </details>
    <label>Arrangement<select data-dress-layout>${options(layouts)}</select></label>
    <button type="button" data-dress-place>Place arrangement</button>
    <div class="fs-prop-pair">
      <label>New object<select data-dress-new>${options(props)}</select></label>
      <button type="button" data-dress-add>Add</button>
    </div>
    <div data-dress-tools hidden>
      <label>Selected object<select data-dress-choice></select></label>
      <button type="button" data-fs-frame-object>Frame object</button>
    </div>
    <details class="fs-eyeline" data-dress-eye hidden>
      <summary>Direct a glance <span data-dress-cues></span></summary>
      <div class="fs-prop-pair">
        <label>Performer<select data-dress-who><option value="a">Actor A</option><option value="b">Actor B</option></select></label>
        <label>Length<select data-dress-span>
          <option value="12">½ second</option><option value="24" selected>1 second</option>
          <option value="48">2 seconds</option><option value="96">4 seconds</option>
        </select></label>
      </div>
      <p>Pause where the eyes should land. Feet turn toward distant marks from the start. Move or remove the object and the actor still looks at that spot.</p>
      <button type="button" data-dress-look>Look at selection</button>
      <p role="status" data-dress-glance></p>
      <div class="fs-prop-pair" data-dress-cued hidden>
        <button type="button" data-dress-go>Go to glance</button>
        <button type="button" data-dress-clear>Clear</button>
      </div>
    </details>
    <div data-dress-transform hidden>
      <button type="button" data-dress-suggest>Suggest two choices</button>
      <label>When the player takes control<select data-dress-role aria-describedby="fs-floor-note">${options(gameRoles)}</select></label>
      <p id="fs-floor-note" data-dress-path></p>
      <div data-dress-action hidden>
        <label>Move a detail<select data-dress-response aria-describedby="fs-cue-note">${options(responseTriggers)}</select></label>
        <p id="fs-cue-note" data-dress-cue></p>
        <div data-dress-timing hidden>
          <label>Motion length<select data-dress-duration>${options(cueLengths)}</select></label>
          <div class="fs-prop-pair">
            <button type="button" data-dress-here>Start here</button>
            <button type="button" data-dress-replay>Play cue</button>
          </div>
          <p role="status" data-dress-when></p>
        </div>
      </div>
      <p role="alert" data-dress-blocked hidden></p>
      <p data-dress-instruction>Drag a dot or use the sliders. Each square is one metre. A and B mark the performers’ starting places.</p>
      <button type="button" data-dress-zoom aria-pressed="false">Zoom to selection</button>
      <canvas width="664" height="564" data-dress-map role="img" aria-label="Overhead view of the set"></canvas>
      <button type="button" data-fs-play-floor hidden>Try a choice on this set</button>
      <label>Finish<select data-dress-paint>${options(paints)}</select></label>
      ${Object.entries(distances).map(([key,[label,min,max]])=>`<label>${label} <span class="fs-reading" data-dress-read="${key}" aria-hidden="true"></span>
        <input type="range" min="${min}" max="${max}" step="1" data-dress-value="${key}"></label>`).join('')}
      <div class="fs-prop-pair"><button type="button" data-dress-copy>Duplicate</button>
        <button type="button" data-dress-remove>Remove</button></div>
      <p>Each action can belong to one object. Reassign it and the previous destination stays solid. Use Undo to restore an earlier arrangement.</p>
    </div>
    <p role="status" data-dress-status></p>
  </details>`;
}
export function cutawayPanel(options){
  return `<dialog class="fs-cutaway" data-fs-insert aria-labelledby="fs-cutaway-title">
    <header><h2 id="fs-cutaway-title">Frame an object</h2>
      <button type="button" data-in-cancel>Cancel</button></header>
    <div class="fs-in-grid">
      <div>
        <canvas data-in-view aria-label="Preview of the cutaway"></canvas>
        <p data-in-read role="status"></p>
        <div class="fs-in-check">
          <label>Preview <output data-in-at></output>
            <input type="range" min="1" max="1" value="1" data-in-frame>
          </label>
          <canvas data-in-meter aria-hidden="true" hidden width="960" height="40"></canvas>
          <p data-in-step></p>
          <div><button type="button" data-in-scan>Check movement</button>
            <button type="button" data-in-worst hidden>Most blocked</button></div>
          <button type="button" data-in-compare hidden>Compare angles for this cut</button>
          <p role="status" data-in-summary></p>
        </div>
      </div>
      <div class="fs-in-tools">
        <label>Subject<select data-in-object></select></label>
        <div class="fs-in-pair">
          <label>Framing<select data-in-size>${options({full:'Whole object',medium:'Closer',close:'Detail',room:'Wide'})}</select></label>
          <label>Angle<select data-in-height>${options({high:'From above',eye:'Level',low:'From below'})}</select></label>
        </div>
        <label>Move around <output data-in-value></output>
          <input type="range" data-in-yaw min="-32" max="32" step="1"></label>
        <button type="button" data-in-find>Find a clearer angle here</button>
        <p data-in-result role="status" hidden></p>
        <label>Duration<select data-in-time></select></label>
        <p>The camera holds this spot even if you move the object later. The scene keeps its timing and sound.</p>
        <button type="button" class="ac-main" data-in-apply>Insert cutaway</button>
      </div>
    </div>
  </dialog>`;
}
