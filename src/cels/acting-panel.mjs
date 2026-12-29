import {actions,cast,expressions,samples} from './blocking.mjs';
import {angles,possession} from './duet.mjs';
import {styles,endings} from './inbetweens.mjs';
import {palettes} from './study.mjs';

export function poseDialog(e,team=false){
  const options=map=>Object.entries(map).map(([value,row])=>
    `<option value="${value}">${e(Array.isArray(row)?row[0]:row)}</option>`).join('');
  return `<dialog data-performer class="ce-direct" aria-labelledby="ce-perform-title">
    <header class="ce-bar">
      <h2 id="ce-perform-title">Direct poses</h2>
      <button type="button" data-act="cancel" autofocus>Back to desk</button>
    </header>
    <div class="ce-acting">
      <div class="ce-screen">
        <div class="ce-preview"><canvas data-act="screen" aria-label="Preview of the proposed action"></canvas></div>
        <div class="ce-bar">
          <button type="button" data-act="play">Play</button>
          <span data-act="duration"></span>
          <label class="ce-inline">FPS<input data-act="fps" type="number" min="1" max="60" required></label>
        </div>
        <div class="ce-sequence" role="group" aria-label="Key drawings" data-act="strip"></div>
        <div class="ce-row">
          <button type="button" data-act="duplicate">Duplicate pose</button>
          <button type="button" data-act="drop">Remove</button>
          <button type="button" data-act="undo">Undo</button>
          <button type="button" data-act="reset">Reset poses</button>
          <button type="button" data-act="exchange">Try a handoff</button>
          <button type="button" data-act="meet" hidden>Bring hands together</button>
        </div>
        <p data-act="from"></p>
        ${team?`<div class="ce-people" data-act="directions" hidden>
          <div data-act="differences" hidden><p data-act="disputed"></p>
            <button type="button" data-act="use-brief">Try these choices from the brief</button>
          </div>
          <details data-act="decisions">
            <summary>Who proposed what</summary>
            <p>These are the original directions. Your changes stay in this draft. Adding the drawings leaves the team replies intact.</p>
            <div data-act="people"></div>
          </details>
        </div>`:''}
      </div>
      <div class="ce-directions">
        <fieldset>
          <legend>Whole action</legend>
          <label>Actor<select data-act="actor">${options(cast)}</select></label>
          <label>Partner<select data-act="partner"><option value="none">Solo performance</option>${options(cast)}</select></label>
          <div class="ce-choices">
            <label>Colors<select data-act="theme">${options(palettes)}</select></label>
            <label>Prop<select data-act="prop">
              <option value="none">Empty hands</option><option value="letter">Letter</option><option value="orb">Orb</option>
            </select></label>
          </div>
          <label>Between poses<select data-act="motion">${options(styles)}</select></label>
          <label data-act="finish">Final hold<select data-act="ending">${options(endings)}</select></label>
          <label class="ce-inline"><input type="checkbox" data-act="scenery"> Skyline on blank stage</label>
        </fieldset>
        <fieldset>
          <legend data-act="heading"></legend>
          <div class="ce-choices">
            <label>Movement<select data-act="action">${options(actions)}</select></label>
            <label>Expression<select data-act="face">${options(expressions)}</select></label>
          </div>
          <div class="ce-second" data-act="second" hidden>
            <div class="ce-choices">
              <label>Reaction<select data-act="reaction">${options(actions)}</select></label>
              <label>Partner’s face<select data-act="emotion">${options(expressions)}</select></label>
            </div>
            <label>Camera<select data-act="angle">${options(angles)}</select></label>
            <label data-act="handover">Prop position<select data-act="holder">${options(possession)}</select></label>
            <details>
              <summary>Move the partner</summary>
              <label>Across the stage<input type="range" data-act="across" min="-100" max="100" step="1"></label>
              <label>Lift or lower<input type="range" data-act="elevation" min="-40" max="40" step="1"></label>
              <label class="ce-inline"><input type="checkbox" data-act="turn"> Face away</label>
            </details>
          </div>
          <div class="ce-choices ce-labels">
            <label>Pose note<input dir="auto" data-act="note" maxlength="200"></label>
            <label>Frames<input type="number" data-act="hold" min="1" max="240" required></label>
          </div>
          <label>Across the stage<input type="range" data-act="x" min="-100" max="100" step="1"></label>
          <label>Lift or lower<input type="range" data-act="lift" min="-40" max="40" step="1"></label>
          <label class="ce-inline"><input type="checkbox" data-act="flip"> Face the other way</label>
          <label class="ce-inline" data-act="step"><input type="checkbox" data-act="still"> Hold until the next pose</label>
        </fieldset>
        <label>Start from another sequence
          <select data-act="starter">
            <option value="sheet">Current exposure sheet</option>
            ${team?'<option value="team">Original team performance</option>':''}
            ${options(samples)}
          </select>
        </label>
      </div>
    </div>
    <footer class="ce-bar">
      <p class="ce-tip" role="status" data-act="message"></p>
      <button type="button" data-act="add" class="ce-primary">Add editable drawings</button>
    </footer>
  </dialog>`;
}
