import {moods,replies} from './replies.mjs';

function booth(){
  return `<div class="qr-row"><button type="button" data-q-booth>Record this reply</button>
    <button type="button" data-q-library>Use a project voice</button></div>
  <p data-q-source-note hidden></p>
  <dialog class="qr-booth" aria-labelledby="qr-booth-heading" data-q-studio>
    <header><h3 id="qr-booth-heading">Voice booth</h3><button type="button" data-q-mic-exit>Close</button></header>
    <div data-q-script></div>
    <p data-q-mic-state role="status"></p>
    <div data-q-mic-ready>
      <button type="button" class="ac-main" data-q-mic-begin>Start microphone</button>
      <p>Speak after the countdown. Record up to 24 seconds. Audio stays on this device until you keep it.</p>
    </div>
    <div data-q-borrow hidden>
      <label>Pinned WAV or MP3<select data-q-readings></select></label>
      <button type="button" data-q-load-take>Open recording</button>
      <button type="button" data-q-refresh-takes>Refresh</button>
      <p>Hear up to the first minute. Keep a selection up to 30 seconds. The original stays in your Library.</p>
    </div>
    <div data-q-mic-live hidden>
      <meter min="0" max="1" value="0" data-q-input-level aria-label="Microphone level"></meter>
      <div class="qr-row"><button type="button" data-q-mic-stop>Cancel</button><output data-q-mic-time></output></div>
    </div>
    <div data-q-take hidden>
      <canvas data-q-wave width="960" height="144" aria-label="Recording waveform. Set the selection with the start and end controls."></canvas>
      <div class="qr-trim">
        <label>Start in seconds<input type="number" inputmode="decimal" min="0" step="0.01" data-q-in></label>
        <label>End in seconds<input type="number" inputmode="decimal" min="0.10" step="0.01" data-q-out></label>
        <button type="button" data-q-full>Reset</button>
      </div>
      <div class="qr-row"><button type="button" data-q-hear-take>Play with face</button><span data-q-length></span>
        <button type="button" data-q-quiet-ends>Trim quiet ends</button></div>
      <label>Take name<input type="text" dir="auto" maxlength="100" required data-q-take-title></label>
      <p>Keep &amp; assign saves this selection to your project Library. Save the quest to use it in the game.</p>
      <div class="qr-row qr-keep">
        <button type="button" class="ac-main" data-q-pin-voice>Keep &amp; assign</button>
        <button type="button" data-q-redo>Discard</button>
        <button type="button" data-q-wav>WAV ↓</button>
      </div>
    </div>
  </dialog>`;
}

export function replyPanel(saved,canPin){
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
      ${canPin?booth():''}
      ${canPin&&saved?`<p><a data-q-ask-voice hidden>Audition two readings with the voice team</a>
        <span data-q-save-voice hidden>Save a version to audition your changes.</span></p>`:''}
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
