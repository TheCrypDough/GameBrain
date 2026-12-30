import {StudioError} from '../studio-fields.mjs';
import {soundEvents} from './sound-cues.mjs';
import {genreOf} from './kinds.mjs';

// These are the repeatable game actions, not the once-only film introductions.
// Only a chosen line travels to the game. Never keep the imported track here.
export function readPlayHints(genre,rows){
  const available=new Map(soundEvents(genre));
  function check(ok){
    if(!ok)throw new StudioError('Use one short hint per action, up to 120 characters for 0.5 to 15 seconds.');
  }
  check(Array.isArray(rows)&&rows.length<=available.size);
  return rows.map(row=>{
    check(row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===3);
    const {event,text,ms}=row;
    check(available.delete(event)&&Number.isSafeInteger(ms)&&ms>=500&&ms<=15000&&
      typeof text==='string'&&text.trim()&&text.length<=120&&text.isWellFormed()&&!/\p{Cc}/u.test(text));
    return {event,text:text.trim(),ms};
  }).sort((a,b)=>a.event<b.event?-1:1);
}

export function hintControls(view,portable,e){
  const hints=(portable?view.playHints:view.saved?.playHints)??[];
  if(portable&&!hints.length)return '';
  const bar=`<div class="lv-coach" data-hint-bar ${hints.length?'':'hidden'}>
      <button type="button" data-hint-toggle aria-pressed="true">Hints on</button>
      <button type="button" data-hint-again disabled>Read again</button>
      <div class="lv-hint-space">
        <output data-hint-live role="status" aria-live="polite" aria-atomic="true"></output>
      </div>
    </div>`;
  const data=`<div data-lv-coaching="${e(JSON.stringify(hints))}" hidden></div>`;
  if(portable)return data+bar;
  const options=soundEvents(genreOf(view.data)).map(([id,label])=>`<option value="${id}">${e(label)}</option>`).join('');
  return data+`<details data-hint-edit>
    <summary>Action hints <span data-hint-count></span></summary>
    <div class="lv-cue-controls">
      <label>After the player does this<select data-hint-event>${options}</select></label>
      <label>Show this line<input data-hint-words type="text" maxlength="120" placeholder="What should the player try next?"></label>
      <label>Seconds<input data-hint-duration type="number" inputmode="decimal" min=".5" max="15" step=".001" value="3"></label>
      <button type="button" data-hint-test>Preview</button>
    </div>
    <div class="lv-hint-actions">
      <button type="button" data-hint-apply>Set hint</button>
      <button type="button" data-hint-cancel hidden>Discard edit</button>
      <button type="button" data-hint-remove hidden>Remove hint</button>
    </div>
    <output data-hint-preview role="status"></output>
    <p data-hint-info role="status"></p>
    <details data-hint-import>
      <summary>Bring in a screen test</summary>
      <p>In a specialist draft, choose Try on screen and save the cues file. Pick one line here. Its duration begins when the action happens.</p>
      <label>Screen cues JSON<input data-hint-file type="file" accept=".json,application/json"></label>
      <div data-hint-lines hidden>
        <label>Line to try<select data-hint-choice></select></label>
        <p data-hint-sample></p>
        <button type="button" data-hint-copy>Use this line</button>
      </div>
      <p data-hint-read role="status"></p>
    </details>
    <p class="ac-hint">Save the level to keep your hints. The browser game and Godot project include all assigned lines. Only the rules travel in Level JSON. If actions coincide, the last matching hint wins.</p>
    <ul data-hint-list></ul>
  </details>`+bar;
}
