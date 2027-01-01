import {visitHeader,speechPanel,visitControls} from './visit-page.mjs';
import {stageStyles} from './stage-style.mjs';
import {moves} from './recipe.mjs';
import {tests,movement,gestures} from './game-motion.mjs';

export function actorGameContent(view,e){
  const {project,take,portable=false,visitor,gesture,practice,canFilm,actors=[],options=[],selected}=view;
  const back=portable||visitor?'':'/studio/projects/'+project.id+'/actors/'+take.id;
  const {style,look}=view;
  const key=style?.source==='project'?look?.key:style?.source;
  const palette=look?.style??(style?.source==='project'?style:null);
  const chooser=visitor?'':`<div class="ag-look">
    <label>Game look<select data-game-look>
      <option value="">Original light</option>
      ${palette?`<option value="project" data-key="${e(look?.key??'')}" data-profile="${e(JSON.stringify(palette))}"${style?.source==='project'?' selected':''}>${look?'Project look · v'+look.version:'Saved palette'}</option>`:''}
      ${Object.entries(stageStyles).map(([id,name])=>`<option value="${id}"${style?.source===id?' selected':''}>${e(name)}</option>`).join('')}
    </select></label>
    <button data-game-compare disabled title="Compare lighting · G">Original</button>
  </div>`;
  const direction=visitor?'':`<div class="ag-gesture">
    <small data-game-rate></small>
    ${portable?'':`<small>Web and Godot carry the look and pose timing. Contours and glow can differ. The GLB keeps six ungraded clips.</small>
      ${practice||gesture?'':`<a href="${back}/stage" data-game-stage>Film this look →</a>`}`}
  </div>`;
  const suffix=selected?'?performance='+e(selected.version_id):'';
  const styled=suffix+(key?(suffix?'&amp;':'?')+'fitting='+e(key):'');
  const choice=selected&&!options.some(v=>v.version_id===selected.version_id)?[selected,...options]:options;
  const capture=portable||visitor?'':'/studio/projects/'+project.id+'/content/motion/perform';
  const actorsPath=portable||visitor?'':'/studio/projects/'+project.id+'/actors';
  const clips=movement(take.data,gesture);
  const saved=take.data.motion;
  const list=Object.entries(moves).map(([key,[name]])=>{
    const {seconds,speed}=clips[key];
    return `<li data-move-row="${key}"><span>${gesture&&key==='greet'?'Gesture':e(name)}${key===saved?' · Take':''}</span>
      <span>${speed?speed.toFixed(2)+' m/s':'—'}</span><span>${seconds.toFixed(2)} s</span></li>`;
  }).join('');
  const views=Object.entries(tests).filter(([key])=>!visitor||key!=='lane').map(([key,label])=>
    `<button data-game-view="${key}" aria-pressed="${key==='court'}">${e(label)}</button>`).join('');
  const actions=gestures.map((key,i)=>
    `<button data-game-act="${key}">${gesture&&key==='greet'?'Gesture':moves[key][0]} <kbd>${['Space','E','Q'][i]}</kbd></button>`).join('');
  return `<section class="ac ag" data-actor-game="${e(JSON.stringify(take.data))}"${gesture?` data-gesture="${e(JSON.stringify(gesture))}"`:''}${visitor?` data-visitor="${e(JSON.stringify(visitor.spec))}"`:''}>
    <header class="ac-head">
      ${visitor?visitHeader(view,e):portable?'<h1>Movement range</h1>':`<div><div class="ac-links">
        ${practice?`<a href="${capture}">← Capture a performance</a>
          <a href="${actorsPath}">Design your actor</a>`:`<a href="${back}">← ${e(take.name)} · Take v${take.version}</a>
        <a href="${back}/film">${gesture?'Film original take':'Film this take'}</a>
        <a href="${back}/sprites">${gesture?'Original sprites':'Make sprites'}</a>
        <a data-game-encounter href="/studio/projects/${project.id}/encounters?actor=${take.id}">${gesture?'Original actor in encounter':'Build an encounter'} →</a>`}
      </div><h1>${gesture?'Play your gesture':'Play this actor'}</h1></div>
      <div class="ac-links">
        <a data-game-model href="${back}/game/moves.glb${suffix}" download>Six moves · GLB ↓</a>
        <a data-game-kit href="${back}/game/moves.zip${styled}" download>Web &amp; Godot kit ↓</a>
      </div>`}
    </header>
    <div class="ag-body">
      <div class="ag-main">
        <div class="ag-bar" role="group" aria-label="Play space" data-game-modes>
          ${views}<button data-game-reset>Reset</button>
        </div>
        ${chooser}
        <div class="ag-field">
          <canvas tabindex="0" data-game-screen width="960" height="576" aria-label="${visitor?'Meeting in the courtyard':'Movement test'}" aria-describedby="ag-keys"></canvas>
          <span class="ag-chip" data-game-count role="status">Loading the range…</span>
          <canvas data-game-map aria-hidden="true" width="288" height="198"></canvas>
          <p data-game-problem hidden role="alert"></p>
        </div>
        ${visitor?speechPanel(visitor,e):''}
        <div class="ag-pad" data-game-pad>
          <div class="ag-arrows" role="group" aria-label="Move">
            <button data-game-dir="up" aria-label="Move forward">↑</button>
            <button data-game-dir="left" aria-label="Move left">←</button>
            <button data-game-dir="down" aria-label="Move back">↓</button>
            <button data-game-dir="right" aria-label="Move right">→</button>
          </div>
          <div class="ag-keys">
            <button data-game-run aria-pressed="${saved==='run'}">Run <kbd>Shift</kbd></button>
            ${actions}
          </div>
        </div>
        <p class="ac-hint" id="ag-keys">${gesture?'Tap Gesture or press E to start or stop the captured move. ':''}${visitor?'Talk with F. Escape leaves or stops a walk. Move with WASD, arrows or the buttons. The gold dot is your scene partner. Reset clears the choice.':'Reach five gold markers. Use WASD, arrows or hold the direction buttons. Toggle Run or hold Shift. Move during a jump to travel. Switching views restarts the course.'}</p>
      </div>
      <aside aria-label="Movement settings">
        <div class="ag-heading"><h2>${visitor?(portable?'Movement':'Cast &amp; response'):'Movement'}</h2><button data-game-pause>Pause</button></div>
        <div class="ag-readout"><span data-game-state></span><span data-game-metres>0.0 m</span></div>
        ${direction}
        ${visitor?visitControls(view,e)+'<details><summary>Movement details</summary>':''}
        ${!visitor&&!portable&&(options.length||selected)?`<section class="ag-gesture" data-gesture-menu>
          <h2>Player gesture</h2>
          <form method="get" action="${back}/game">
            <input type="hidden" data-game-keep-look name="fitting" disabled>
            <label>Action on E<select name="performance">
              <option value="">Original wave</option>
              ${choice.map((item,i)=>`<option value="${e(item.version_id)}" data-fit="${e(item.title+' · '+item.label)}"${item.version_id===selected?.version_id?' selected':''}>${i+1} · ${e(item.title)}</option>`).join('')}
            </select></label>
            <small data-game-fit aria-live="polite">${selected?e(selected.title+' · '+selected.label):'Built-in move'}</small>
            <button type="submit">Use this action</button>
          </form>
          ${gesture?`<p>Your character follows the upper body. Feet stay planted.</p>
            <details><summary>Switch game actor</summary><div class="ag-players">
              ${practice?'':`<a href="${actorsPath}/practice/game${styled}" data-game-recast>Practice actor</a>`}
              ${actors.filter(a=>a.id!==take.id).map(a=>`<a href="${actorsPath}/${e(a.id)}/game${styled}" data-game-recast>${e(a.name)} · v${a.version}</a>`).join('')}
              <a href="${actorsPath}">All performances</a>
            </div></details>
            ${canFilm?`<form method="post" action="${back}/game/film">
              <input type="hidden" name="performance" value="${e(selected.version_id)}">
              <label class="ag-include"><input type="checkbox" name="moves" value="six" data-include-moves>
                <span>Include all six moves for a playable film</span></label>
              <button class="action" data-film-gesture>Pin &amp; film this actor</button>
              <small data-game-keep>Save only the gesture on this actor. Film Stage opens a new shot.</small>
            </form>`:''}
            <p>The GLB and kit include this gesture as <code>greet</code>. Your saved actor and full-body take stay unchanged.</p>`:''}
          <a href="${capture}">Capture a new move</a>
        </section>`:''}
        <ul class="ag-table">${list}</ul>
        <p class="ac-hint">The game moves the actor by the length of each step. The six clips play in place, so an engine can control position.</p>
        ${visitor?'</details>':portable||practice?'':`<p class="ac-hint">To change the pace or stride, <a href="${back}">edit the performance</a> and save a new version.</p>
        <details>
          <summary>What’s in the GLB?</summary>
          <p>Your saved model with six named actions. The game camera, course, controller and private project notes stay here. For a single clip with authored travel, use the take’s own GLB.</p>
        </details>
        <p class="ac-hint">The kit includes an offline player, the six moves, movement data and an editable Godot 4 project. It leaves out private names, notes and crew replies.</p>`}
      </aside>
    </div>
  </section>${portable?'':'<script type="module" src="/figure/game-client.mjs"></script>'}`;
}
