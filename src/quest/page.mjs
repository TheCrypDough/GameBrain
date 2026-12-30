import {replyPanel} from './reply-panel.mjs';
import {castPanel} from './cast-panel.mjs';
import {crewPanel} from '../figure/crew-page.mjs';
import {names,options,places,purposes} from './track.mjs';

const label=(key)=>names[key]?.[0]??options[key][0];
function field(key){
  const attrs=`data-q-field="${key}"`;
  const control=names[key]?(names[key][1]>100?
    `<textarea ${attrs} rows="3" maxlength="${names[key][1]}" dir="auto"></textarea>`:
    `<input ${attrs} maxlength="${names[key][1]}" dir="auto">`):
    `<select ${attrs}>${options[key][1].map(v=>`<option>${v}</option>`).join('')}</select>`;
  return `<label>${label(key)}${control}</label>`;
}
function tools({crew,saved,canPin},base,e){
  return `<aside class="qr-tools">
    <details open><summary>World &amp; rules</summary>
      <div class="ac-fields">${['theme','memory','maker','envoy','item','tool','supply','yield','cost','favor','xpA','xpB','gateXP'].map(field).join('')}</div>
      <p>The maker pays one less to craft. The envoy needs one less to recruit. Each skill awards 2 XP once. A low reward can make the second route necessary.</p>
    </details>
    ${castPanel(base)}
    ${replyPanel(saved,canPin)}
    <details><summary>People &amp; choices</summary>
      <p>You can reach the relic before accepting the offer. Refusing leaves that route open. The keeper pays once, after the decision.</p>
      <div class="ac-fields">${field('keeper')}${field('ally')}</div>
      ${['offer','refusal','first','aLine','echoA','second','bLine','echoB'].map(field).join('')}
    </details>
    <details data-q-map><summary>Places &amp; roads</summary>
      <p>Choose a marker here. Turn on Move marker and tap a new position on the map, or use the grid sliders.</p>
      <label>Marker<select data-q-marker>${purposes.map((purpose,i)=>`<option value="${i}">${i+1}. ${purpose}</option>`).join('')}</select></label>
      ${places.map((k,i)=>`<div data-q-name="${i}">${field(k)}</div>`).join('')}
      <div class="lv-row"><button data-q-position aria-pressed="false">Move marker</button><button data-q-reset-map>Reset roads &amp; pins</button></div>
      <label>Across <input type="range" min="2" max="18" step="1" data-q-x></label>
      <label>Down <input type="range" min="2" max="10" step="1" data-q-y></label>
      <fieldset><legend>Two-way roads</legend><div data-q-roads></div></fieldset>
    </details>
    <details><summary>Check both endings</summary>
      <p>Run both classes and both outcomes on this map. One route starts by declining. The other visits the relic before taking the job.</p>
      <button data-q-test>Rehearse routes</button>
      <section data-q-results aria-live="polite"></section>
    </details>
    <div class="lv-row">
      <button data-lv-export>Quest file ↓</button>
      <button data-lv-import>Import quest</button>
      <input type="file" accept=".json,application/json" data-lv-file hidden>
    </div>
    <p>Quest files and playable builds include your labels, roads, rules and written lines. Save a private version before importing.</p>
    ${crewPanel(crew,saved,base,e,{object:'quest',back:'See map'})}
    ${crew&&!crew.runs.length?`<a href="${base}/workspace/${crew.id}#team-work">Check the crew’s proposals →</a>`:''}
  </aside>`;
}
function storyPane({origin,proposed},base,e){
  return `<details class="qr-source" id="quest-opening" data-q-source="${e(JSON.stringify({origin,proposed}))}"${proposed?' open':''}>
    <summary>Story at <span data-q-tower dir="auto"></span> <span data-q-origin-label></span></summary>
    <section data-q-active hidden>
      <h3 data-q-adapted></h3>
      <p data-q-origin></p>
      <div class="qr-row">
        <button data-q-play-cut class="ac-main">Play from the decision site</button>
        <button type="button" data-q-newer hidden>Compare with a newer approval</button>
        <button data-q-drop>Remove opening &amp; reactions</button>
      </div>
      <p>The shortcut plays a route to this site with your maker and replaces the current playtest. Removing the opening leaves your choices, keeper and exit lines in place.</p>
    </section>
    <div class="qr-row">
      <button data-q-find>Browse approved scenes</button>
      <a href="${base}/story-lab" target="_blank" rel="noopener">Open Story Lab ↗</a>
      <button data-q-undo-story hidden>Undo scene change</button>
    </div>
    <p role="status" data-q-notice></p>
    <label data-q-picks hidden>Approved take <select data-q-picker></select></label>
    <section data-q-diff hidden>
      <h3 data-q-candidate></h3>
      <p data-q-timing></p>
      <p>Compare both paths. Keep any of your lines. Local rewrites start checked. The opening, clue and reactions travel together.</p>
      <div data-q-content></div>
      <label class="qr-check"><input type="checkbox" data-q-offer> Use the opening as the keeper’s offer too</label>
      <p data-q-offer-line dir="auto"></p>
      <p>You can edit the keeper, actions and exit under People &amp; choices. Notes, scene title, location and review stay in Studio.</p>
      <p role="status" data-q-result></p>
      <div class="qr-row">
        <button data-q-use class="ac-main">Use these paths</button>
        <button data-q-cancel>Cancel</button>
      </div>
    </section>
  </details>`;
}
export function questPage(view,base,e,portable,files){
  return `<div class="qr">
    ${portable?'':storyPane(view,base,e)}
    <dialog data-q-screening aria-label="Before the decision" class="qr-film">
      <canvas data-q-cut width="1024" height="352" aria-hidden="true"></canvas>
      <progress data-q-time value="0" max="1" aria-label="Opening progress"></progress>
      <div class="qr-captions" aria-live="polite">
        <b data-q-cut-place dir="auto"></b>
        <p data-q-caption dir="auto"></p>
        <p data-q-hint dir="auto" hidden></p>
      </div>
      <div class="qr-row"><button data-q-pause>Pause</button><button class="ac-main" data-q-skip>Skip to choice</button></div>
    </dialog>
    <div class="qr-layout">
      <section class="qr-world" aria-label="Play the quest">
        <div class="qr-row"><span data-q-here></span><span data-q-xp></span></div>
        <div class="qr-row qr-views">
          <button type="button" data-q-view>Explore in 3D</button>
          <button type="button" data-q-camera hidden>Follow player</button>
        </div>
        <div class="qr-map-frame" data-q-board hidden>
          <canvas data-q-journey width="1200" height="720" tabindex="0" aria-label="Walk the quest roads. Use arrow keys or W A S D. Escape cancels a walk. Travel buttons are below." hidden></canvas>
          <div class="qr-pins" data-q-pins></div>
        </div>
        <div class="qr-road" data-q-on-road hidden>
          <div><span>Walking to </span><strong data-q-destination dir="auto"></strong>
            <progress max="1" value="0" data-q-progress aria-label="Progress along the road"></progress></div>
          <button type="button" data-q-finish-road>Finish walk</button>
          <button type="button" data-q-cancel-road>Turn back</button>
        </div>
        <span class="qr-small" data-q-road-tip role="status" hidden></span>
        <canvas data-ac-canvas data-q-map-view width="1200" height="720" tabindex="0" aria-label="Quest map. Use the named travel buttons below to follow a road."></canvas>
        <div class="qr-band" data-q-bag></div>
        <section class="qr-story" aria-label="Current encounter">
          <canvas width="280" height="280" data-q-face role="img" hidden></canvas>
          <div class="qr-row"><strong data-q-speaker dir="auto"></strong><span data-q-count></span></div>
          <p data-q-line aria-live="polite" dir="auto"></p>
          <button type="button" data-q-hear hidden>Hear line</button>
          <button data-q-watch hidden>Replay opening</button>
          <div class="qr-row" data-q-actions></div>
          <div data-q-to><span class="qr-small">Travel to</span><div class="qr-row" data-q-exits></div></div>
          <p data-q-goal></p>
        </section>
        <div class="lv-row qr-nav">
          <button data-q-back>Undo turn</button><button data-q-branch>Revisit choice</button><button data-q-restart>Restart</button>
        </div>
        <details><summary>Journal &amp; play saves</summary>
          <p data-q-log></p>
          <div class="lv-row"><button data-q-save>Save progress ↓</button><button data-q-restore>Load progress</button>
          <input type="file" accept=".json,application/json" data-q-upload hidden></div>
          <p>Progress saves contain the public quest and your choices. You can resume on the same version.</p>
        </details>
        <p data-q-message role="status"></p>
        <p data-q-error role="alert"></p>
        <details><summary>How to play</summary>
          <p>Choose your class. Tap a marked neighbor or a travel button to follow a road. The offer can wait. Gather supplies for a tool or an ally. Each earns 2 XP.</p>
          <p>In 3D, choose Follow player to get closer. Hold an arrow or W, A, S or D toward a stop. Release to pause. Hold the opposite direction to retrace your steps or press Escape to cancel. Switching to the illustrated map cancels an unfinished walk.</p>
          <p>Recover the relic at the castle. Choose a side at the tower. Return home to see what changed, collect your reward and reach the pass. The other route can earn the last XP you need.</p>
        </details>
        ${files}
      </section>
      ${portable?'':tools(view,base,e)}
    </div>
  </div>`;
}
