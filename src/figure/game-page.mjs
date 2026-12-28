import {visitHeader,speechPanel,visitControls} from './visit-page.mjs';
import {moves} from './recipe.mjs';
import {tests,movement,gestures} from './game-motion.mjs';

export function actorGameContent(view,e){
  const {project,take,portable=false,visitor}=view;
  const back=portable||visitor?'':'/studio/projects/'+project.id+'/actors/'+take.id;
  const clips=movement(take.data);
  const saved=take.data.motion;
  const list=Object.entries(moves).map(([key,[name]])=>{
    const {seconds,speed}=clips[key];
    return `<li data-move-row="${key}"><span>${e(name)}${key===saved?' · Take':''}</span>
      <span>${speed?speed.toFixed(2)+' m/s':'—'}</span><span>${seconds.toFixed(2)} s</span></li>`;
  }).join('');
  const views=Object.entries(tests).filter(([key])=>!visitor||key!=='lane').map(([key,label])=>
    `<button data-game-view="${key}" aria-pressed="${key==='court'}">${e(label)}</button>`).join('');
  const actions=gestures.map((key,i)=>
    `<button data-game-act="${key}">${moves[key][0]} <kbd>${['Space','E','Q'][i]}</kbd></button>`).join('');
  return `<section class="ac ag" data-actor-game="${e(JSON.stringify(take.data))}"${visitor?` data-visitor="${e(JSON.stringify(visitor.spec))}"`:''}>
    <header class="ac-head">
      ${visitor?visitHeader(view,e):portable?'<h1>Movement range</h1>':`<div><div class="ac-links">
        <a href="${back}">← ${e(take.name)} · Take v${take.version}</a>
        <a href="${back}/film">Film this take</a>
        <a href="${back}/sprites">Make sprites</a>
        <a data-game-encounter href="/studio/projects/${project.id}/encounters?actor=${take.id}">Build an encounter →</a>
      </div><h1>Play this actor</h1></div>
      <div class="ac-links">
        <a data-game-model href="${back}/game/moves.glb" download>Six moves · GLB ↓</a>
        <a data-game-kit href="${back}/game/moves.zip" download>Web &amp; Godot kit ↓</a>
      </div>`}
    </header>
    <div class="ag-body">
      <div class="ag-main">
        <div class="ag-bar" role="group" aria-label="Play space" data-game-modes>
          ${views}<button data-game-reset>Reset</button>
        </div>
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
        <p class="ac-hint" id="ag-keys">${visitor?'Talk with F. Escape leaves or stops a walk. Move with WASD, arrows or the buttons. The gold dot is your scene partner. Reset clears the choice.':'Reach five gold markers. Use WASD, arrows or hold the direction buttons. Toggle Run or hold Shift. Move during a jump to travel. Switching views restarts the course.'}</p>
      </div>
      <aside aria-label="Movement settings">
        <div class="ag-heading"><h2>${visitor?(portable?'Movement':'Cast &amp; response'):'Movement'}</h2><button data-game-pause>Pause</button></div>
        <div class="ag-readout"><span data-game-state></span><span data-game-metres>0.0 m</span></div>
        ${visitor?visitControls(view,e)+'<details><summary>Movement details</summary>':''}
        <ul class="ag-table">${list}</ul>
        <p class="ac-hint">The game moves the actor by the length of each step. The six clips play in place, so an engine can control position.</p>
        ${visitor?'</details>':portable?'':`<p class="ac-hint">To change the pace or stride, <a href="${back}">edit the performance</a> and save a new version.</p>
        <details>
          <summary>What’s in the GLB?</summary>
          <p>Your saved model with six named actions. The game camera, course, controller and private project notes stay here. For a single clip with authored travel, use the take’s own GLB.</p>
        </details>
        <p class="ac-hint">The kit includes an offline player, the six moves, movement data and an editable Godot 4 project. It leaves out private names, notes and crew replies.</p>`}
      </aside>
    </div>
  </section>${portable?'':'<script type="module" src="/figure/game-client.mjs"></script>'}`;
}
