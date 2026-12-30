import {moods,replies} from './replies.mjs';

export function replyPanel(){
  return `<details data-q-direct class="qr-direct">
    <summary>Direct a reply</summary>
    <p>Try a line and a look together. Rehearsing here leaves the player on the same turn.</p>
    <label>Moment<select data-q-cue>${Object.entries(replies).map(([cue,[role,title]])=>
      `<option value="${cue}">${role==='keeper'?'Keeper':'Ally'} · ${title}</option>`).join('')}</select></label>
    <div class="qr-reading">
      <canvas width="280" height="280" data-q-try-face hidden role="img"></canvas>
      <div><strong dir="auto" data-q-try-name></strong>
        <p data-q-try-line dir="auto"></p></div>
    </div>
    <label>Expression<select data-q-expression>
      <option value="">Automatic</option>
      ${Object.entries(moods).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}
    </select></label>
    <label>Dialogue<textarea data-q-spoken dir="auto" rows="3"></textarea></label>
    <p data-q-qualification></p>
    <div class="qr-row">
      <button type="button" data-q-replay-face>Replay expression</button>
      <button type="button" data-q-natural>Use game line</button>
    </div>
    <p>A quest file includes your words and expressions. The browser and Godot animate the faces.</p>
  </details>`;
}
