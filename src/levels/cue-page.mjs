import {cueEvents} from './sound-cues.mjs';
import {genreOf} from './kinds.mjs';

export function cueControls(view,base,portable,e){
  if(portable?!view.sounds:!view.cueDeck)return '';
  const bank=portable?view.sounds:view.cueDeck;
  const monitor=`<div data-cue-bar ${portable?'':'hidden'}>
    <button data-cue-power type="button" aria-pressed="false">Action sounds off</button>
    <label><input type="checkbox" data-cue-captions checked> Sound captions</label>
    <output data-cue-now role="status"></output>
  </div>`;
  const data=`<div data-lv-sounds="${e(JSON.stringify(bank))}" hidden></div>`;
  if(portable)return data+monitor;
  const link=`<a href="${base}/content/sounds/edit" target="_blank" rel="noopener">Open Sound edit ↗</a>`;
  const options=cueEvents(genreOf(view.data)).map(([id,label])=>`<option value="${id}">${e(label)}</option>`).join('');
  return data+`<details data-cue-edit id="action-sounds">
    <summary>Action sounds <span data-cue-count></span></summary>
    <div class="lv-cue-controls">
      <label>When this happens<select data-cue-event>${options}</select></label>
      <label>Play a pinned mix<select data-cue-choice><option value="">No sound</option></select></label>
      <label>Sound caption<input type="text" data-cue-text disabled maxlength="80"></label>
      <button type="button" data-cue-preview disabled>Listen</button>
    </div>
    <button type="button" data-cue-assign hidden>Assign mix</button>

    <p data-cue-hint role="status"></p>
    <p class="ac-hint">Save the level to keep these choices. Games include the full sound of each assigned mix and its caption.
      Use up to 8 actions${view.data.genre==='quest'?' and 9 replies':''} with 30 seconds of distinct mixes. Level JSON keeps only the game rules.</p>
    <p class="ac-hint">${link} · Pin a stereo mix there. <button type="button" data-cue-reload>Refresh sounds</button></p>
  </details><p data-cue-stale role="status" hidden></p>`+monitor;
}
