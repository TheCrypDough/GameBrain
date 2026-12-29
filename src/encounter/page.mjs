import {directionPanel,studyPanel} from '../figure/performance-notes.mjs';
import {crewPanel} from '../figure/crew-page.mjs';
import {defaultFigure} from '../figure/recipe.mjs';
import {options} from './rules.mjs';
import {signals} from '../figure/signals.mjs';

function recorder(runs,path,e){
  const {rows,before}=runs;
  return `<section class="ec-record" id="playtest-recorder" aria-label="Recorded playtests">
    <div class="ac-links">
      <button data-ec-record>Record a new run</button>
      <output hidden data-ec-length></output>
      <button hidden class="ac-main" data-ec-keep-run>Keep replay →</button>
      <button hidden data-ec-discard>Discard</button>
      <span data-ec-notice role="status"></span>
    </div>
    <p data-ec-opt-in class="ac-hint">Restart and capture up to 30 seconds or 360 game inputs. Only moves and game time are kept when you save. No screen or microphone.</p>
    ${rows.length?`<details><summary>Saved runs · latest #${rows[0].number}</summary>
      <ol data-ec-runs>${rows.map(item=>`<li><a href="${path}/${item.id}">Run ${item.number} · ${e(item.result)}</a></li>`).join('')}</ol>
      ${before?`<button data-ec-older-runs data-older="${before}">Earlier runs</button>`:''}
    </details>`:''}
  </section>`;
}

function inspector({data,cast,actor,crew,saved,history},base,e){
  const control=key=>{
    const [label,choices]=options[key];
    const time=typeof choices[0]==='number'&&key!=='goal';
    return `<label>${e(label)}
      <select data-ec-setting="${key}">${choices.map(c=>
        `<option value="${e(c)}"${c===data[key]?' selected':''}>${e(c)}${time?' f · '+(c/60).toFixed(2)+' s':''}</option>`
      ).join('')}</select></label>`;
  };
  const panel=crewPanel(crew,saved,base,e,{object:'encounter',back:'See encounter'});
  return `<aside aria-label="Design the encounter" class="ec-inspector">
    ${studyPanel(true)}
    ${directionPanel(crew,base,e)}
    ${panel}
    <div class="ac-links">
      <h2>Cast &amp; signals</h2>
      <a href="${base}/actors">Performance Studio →</a>
    </div>
    <label>Your player
      <select data-ec-actor><option value="">Studio player</option>
        ${cast.map(item=>`<option value="${item.id}"${actor===item.id?' selected':''}>${e(item.name)} · v${item.version}</option>`).join('')}
      </select>
    </label>
    <div class="ac-fields">
      ${['creature','glow','pose','pattern'].map(control).join('')}
    </div>
    <div class="ec-heading"><h2>Timing</h2><span>60 fps</span></div>
    <div class="ac-fields">
      ${['warning','impact','guard','recovery'].map(control).join('')}
    </div>
    ${control('goal')}
    <p class="ac-hint">The first warning lasts 30 frames longer. A lane change takes 9 frames. Each new setting resets the playtest.</p>
    <div class="ec-heading"><h2>Guard cue</h2><a href="${base}/film-stage">Film stage →</a></div>
    <label>Signal when guarding opens
      <select data-ec-signal>
        <option value="">No extra signal</option>
        ${Object.entries(signals).map(([key,[label]])=>
          `<option value="${key}"${key===data.signal?' selected':''}>${e(label)}</option>`).join('')}
      </select>
    </label>
    <div class="ac-links">
      <button data-ec-listen>Listen</button><button data-ec-wav>Save WAV ↓</button>
    </div>
    <p class="ac-hint">Save the cue with this encounter to use it in the playable game and new highlights. On Film stage, add the same sound by name.</p>
    <details><summary>How the lanes change</summary>
      <p>Follow marks your current lane. Alternate switches between one and two. Split always marks two after the first round. One lane is always clear.</p>
    </details>
    <details id="encounters"${!saved&&history.rows.length?' open':''}><summary>Saved encounters</summary>
      <ol data-ec-history>${history.rows.map(item=>`<li><a href="${base}/encounters/${item.id}"${item.id===saved?.id?' aria-current="page"':''}>${e(item.title)} · v${item.version}</a></li>`).join('')}</ol>
      ${history.before?`<button data-ec-more="${history.before}">Earlier versions</button>`:history.rows.length?'':'<p>Save the current encounter to keep a version.</p>'}
    </details>
  </aside>`;
}

export function encounterContent({project,view,portable=false},e){
  const {saved,crew,cast,actor,data,built,canBuild}=view;
  const base=portable?'':'/studio/projects/'+project.id,path=base+'/encounters';
  const offers=crew?.runs.flatMap(run=>run.people.flatMap(p=>p.settings))??[];
  const config=portable?{data,portable,player:view.player}:
    {data,portable,player:defaultFigure,cast,actor,workflow:crew?.id??null,previous:saved?.id??null,credits:saved?.credits??[],offers};
  const current=!saved||saved.latest===saved.id;
  const button=(key,title,shortcut)=>`<button data-ec-play="${key}">${title} <kbd>${shortcut}</kbd></button>`;
  return `<section class="ac ec" inert data-encounter="${e(JSON.stringify(config))}" data-project="${base}" data-studio="${path}">
    ${portable?`<h1>${e(data.title)}</h1>`:`<header class="ac-head">
      <div>
        <div class="ac-links">
          <a href="${base}/workspace">← Workspace</a>
          <a href="${base}/workspace${crew?'/'+crew.id:'?job=combat'}">${crew?'Crew replies':'Combat team'}</a>
          <a href="#encounters" data-ec-open>Versions</a>
        </div>
        <h1>Encounter Studio</h1>
      </div>
      <div class="ac-save">
        <label><span class="sr-only">Encounter title</span><input data-ec-title dir="auto" maxlength="80" value="${e(data.title)}"></label>
        ${current?`<button data-ec-save class="ac-main">${saved?'Save v'+(saved.version+1):'Save encounter'}</button>`:''}
        ${saved?'<button data-ec-fork>Save as new</button>':''}
      </div>
    </header>
    <div class="ac-status">
      <span data-ec-status role="status">${saved?'Saved privately · v'+saved.version:'Private draft'}</span>
      ${current?'':`<a href="${path}/${saved.latest}">Open latest</a>`}
      ${saved?.copied?`<a href="${path}/${saved.copied}">Copied from</a>`:''}
      <span data-ec-error role="alert"></span>
    </div>`}
    ${saved?`<div class="ec-deliver">
      <a href="#playtest-recorder">Record &amp; replays${view.runs.rows.length?' · '+view.runs.rows[0].number:''} ↓</a>
      <a data-ec-download href="${path}/${saved.id}/play.html" download>Play offline ↓</a>
      ${canBuild&&!built?`<details data-ec-prepare>
        <summary>Build for Canvas</summary>
        <form data-ec-build><label>Revision name
          <input data-ec-label required maxlength="80" value="${e(data.creature)} · v${saved.version}"></label>
          <button>Create private revision</button>
        </form>
        <p>Players see the creature, rules and actor. The encounter title, actor name and team notes stay here. Publishing is separate.</p>
      </details>`:''}
      <div data-ec-review class="ac-links"${built?'':' hidden'}>
        <a data-ec-canvas href="${base}/canvas?revision=${built??''}">Review in Canvas →</a>
        <a data-ec-release href="${base}#revision-${built??''}">Release status</a>
      </div>
      <span data-ec-delivery role="status"></span>
    </div>`:''}
    ${view.alternative?`<section class="ec-alternate">
      <div class="ac-links">
        <strong>Guard window · saved ${data.guard} ticks</strong>
        <button data-ec-alternate="${view.alternative}">Try ${view.alternative} ticks</button>
        <button data-ec-revert="${data.guard}">Use saved timing</button>
      </div>
      <p>Each change restarts the encounter. Save as new to keep a separate version. As with any manual edit, changing the window releases its credit.</p>
    </section>`:''}
    <div class="ec-body">
      <div class="ec-playtest">
        <div class="ec-action">
          <div class="ec-scene">
            <canvas data-ac-canvas tabindex="0" width="960" height="600" aria-label="Three lane encounter" aria-describedby="ec-keys"></canvas>
          </div>
          <div class="ec-meter">
            <span data-ec-phase>Ready</span><progress data-ec-clock aria-label="Frames remaining" value="1" max="1"></progress>
            <output data-ec-frames></output>
          </div>
          <div data-ec-call role="status">Move away from a marked lane, or guard just before contact.</div>
          <div class="ec-buttons" data-ec-buttons>
            ${button('left','← Left','A') }${button('right','Right →','D') }${button('guard','Guard','J') }${button('counter','Counter','K')}
          </div>
          <div class="ec-buttons ec-transport">
            <button class="ac-main" data-ec-start>Play</button>
            <button data-ec-step>Step +1</button><button data-ec-speed aria-pressed="false">Half speed</button>
            <button data-ec-reset>Reset</button>
          </div>
        </div>
        <div class="ac-links ec-sound">
          <button data-ec-audio aria-pressed="false">Sound off</button>
          <span class="ac-hint" role="status" data-ec-audio-note></span>
        </div>
        <p class="ac-hint" id="ec-keys">A / D or arrows to move. J to guard once per warning. K to counter after a dodge or guard. A hit costs one heart and the next counter. You have three hearts.</p>
        <span class="ac-hint" data-ec-fallback hidden>Showing a stand-in. Your actor preview needs WebGL 2.</span>
        ${saved?recorder(view.runs,path+'/'+saved.id+'/runs',e):''}
        <details class="ec-log"><summary>Review the last moves</summary><ol data-ec-log></ol></details>
      </div>
      ${portable?'':inspector(view,base,e)}
    </div>
  </section>${portable?'':'<script type="module" src="/encounter/client.mjs"></script>'}`;
}
