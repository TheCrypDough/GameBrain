import {moods,replies} from './replies.mjs';

export function replyPanel(saved){
  return `<details data-q-direct class="qr-direct">
    <summary>Direct a reply</summary>
    ${saved?'<button type="button" data-q-invite>Ask the conversation team</button>':'<p>Save a version to invite the conversation team.</p>'}
    <p>Try a line and a look together. Rehearsing here leaves the player on the same turn.</p>
    <label>Moment<select data-q-cue>${Object.entries(replies).map(([cue,[role,title]])=>
      `<option value="${cue}">${role==='keeper'?'Keeper':'Ally'} · ${title}</option>`).join('')}</select></label>
    <div class="qr-reading">
      <canvas width="280" height="280" data-q-try-face hidden role="img"></canvas>
      <div><strong dir="auto" data-q-try-name></strong>
        <p data-q-try-line dir="auto"></p></div>
    </div>
    <section data-q-read-team hidden aria-label="Team proposal">
      <div class="qr-row"><button type="button" data-q-preview-reply aria-pressed="false">Preview proposal</button>
        <button type="button" data-q-undo-reply>Undo</button></div>
      <p data-q-line-by dir="auto"></p><button type="button" data-q-use-line>Try line</button>
      <p data-q-face-by></p><button type="button" data-q-use-face>Try expression</button>
    </section>
    <label>Expression<select data-q-expression>
      <option value="">Automatic</option>
      ${Object.entries(moods).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}
    </select></label>
    <label>Dialogue<textarea data-q-spoken dir="auto" rows="3"></textarea></label>
    <div data-q-dub hidden>
      <div data-q-price hidden>
        <p>Each class pays a different price. Record one line for both and show the price on Recruit.</p>
        <button type="button" data-q-share-price>Try “Bring me a gift. I’ll show you the way.”</button>
      </div>
      <label>Recorded voice<select data-q-mix></select></label>
      <div class="qr-row"><button type="button" data-q-audition>Listen</button>
        <button type="button" data-q-match hidden>Keep this recording</button>
        <button type="button" data-q-audio>Sound options ↑</button></div>
      <p data-q-dub-hint role="status"></p>
      <p>Listen to see the mouth follow the recording. Use a clean voice without background sounds.</p>
    </div>
    <p data-q-qualification></p>
    <div class="qr-row">
      <button type="button" data-q-replay-face>Replay expression</button>
      <button type="button" data-q-natural>Use game line</button>
    </div>
    <p>A quest file includes your words and expressions. The browser and Godot animate the faces.</p>
  </details>`;
}
