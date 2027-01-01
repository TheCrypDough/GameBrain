import {props,paints,layouts,distances} from './stage-dressing.mjs';

export function dressingPanel(options){
  return `<details class="fs-dressing" data-fs-dressing>
    <summary>Dress the set <span data-dress-count></span></summary>
    <p>Place a room or build one object at a time. The actors and camera stay where they are.</p>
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
      <p data-dress-instruction>Drag a dot or use the sliders. Each square is one metre. A and B mark the performers’ starting places.</p>
      <button type="button" data-dress-zoom aria-pressed="false">Zoom to selection</button>
      <canvas width="664" height="564" data-dress-map role="img" aria-label="Overhead view of the set"></canvas>
      <label>Finish<select data-dress-paint>${options(paints)}</select></label>
      ${Object.entries(distances).map(([key,[label,min,max]])=>`<label>${label} <span class="fs-reading" data-dress-read="${key}" aria-hidden="true"></span>
        <input type="range" min="${min}" max="${max}" step="1" data-dress-value="${key}"></label>`).join('')}
      <div class="fs-prop-pair"><button type="button" data-dress-copy>Duplicate</button>
        <button type="button" data-dress-remove>Remove</button></div>
      <p>The objects are scenery. Players can walk through them. Use Undo to restore an earlier arrangement.</p>
    </div>
    <p role="status" data-dress-status></p>
  </details>`;
}
