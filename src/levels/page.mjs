import {keepWithPiece} from '../production/work-page.mjs';
import {directionPanel} from './direction-page.mjs';
import {hintControls} from './hint-page.mjs';
import {cueControls} from './cue-page.mjs';
import {trialContent} from './team-play-page.mjs';
import {playerContent} from './player-page.mjs';
import {roles as questRoles} from '../quest/costume.mjs';
import {questPage} from '../quest/page.mjs';
import * as quest from '../quest/track.mjs';
import {islandPage} from '../voxel/page.mjs';
import * as voxel from '../voxel/track.mjs';
import {householdPage} from '../life/page.mjs';
import * as life from '../life/track.mjs';
import {crewPanel} from '../figure/crew-page.mjs';
import * as scroll from './track.mjs';
import * as range from '../range/track.mjs';
import {controls as rangeControls,transport as rangeTransport,rangeHelp} from '../range/page.mjs';
import * as patrol from '../patrol/track.mjs';
import {stealthIcons,patrolControls,patrolPads,patrolKeys,patrolHelp} from '../patrol/page.mjs';

import {colorPanel} from './color.mjs';

function transport(portable,stealth){
  return `<div class="lv-game" data-lv-input hidden>
    <div class="lv-row lv-between">
      <strong data-lv-signal role="status"></strong>
      <span data-lv-stats></span>
    </div>
    <div class="lv-trial" data-lv-trial hidden>
      <label><span data-lv-tick></span>
        <input data-lv-seek type="range" min="0" value="0" step="1" aria-label="Route at simulation tick">
      </label>
      <button data-lv-take class="ac-main">Take over</button>
    </div>
    ${stealth?patrolPads():`<div class="lv-pad" data-lv-padbar aria-label="Touch controls">
      <button data-lv-pad="left" aria-label="Move left">←</button>
      <button data-lv-pad="right" aria-label="Move right">→</button>
      <button data-lv-pad="jump" class="ac-main">Jump</button>
    </div>`}
    <div class="lv-row">
      ${portable?'':'<button data-lv-back>Back to edit</button>'}
      <button data-lv-pause>Pause</button>
      <button data-lv-restart>Restart</button>
      ${stealth?'<button data-lv-sound aria-pressed="false">Sound off</button>':''}
      ${portable?'':'<label><input type="checkbox" data-lv-trace> Show path</label>'}
    </div>
    <p class="ac-hint" id="lv-keys">${stealth?patrolKeys:`A / D or arrows to run. Hold Space, W or ↑ for a higher jump. P pauses. Light the flags and reach the gate. Sparks are optional.`}</p>
  </div>`;
}

function playerTools(base){
  return `<div data-lv-panel="player" data-lv-player hidden>
    <h2>Player actions</h2>
    <a href="${base}/levels?designer=new">Direct four actions together →</a>
    <div data-lv-player-sets hidden>
      <label>Saved players<select data-lv-set-choice><option value="">Choose a set of actions</option></select></label>
      <div class="lv-row"><button data-lv-more-sets hidden>Older players</button>
      <a data-lv-set-link hidden>See player directions →</a></div>
    </div>
    <div class="lv-portrait">
      <canvas data-lv-preview width="144" height="144" hidden aria-label="Player action"></canvas>
      <div><p data-lv-action role="status" class="ac-hint"></p>
      <button data-lv-replay hidden>Preview action</button></div>
    </div>
    <div data-lv-casting></div>
    <div class="lv-row">
      <button data-lv-older hidden>Older actions</button>
      <a href="${base}/cels">Draw in Cel Studio →</a>
      <a href="${base}/content/frames/animate">Animate pictures →</a>
      <a data-lv-edit-action hidden>Open this action →</a>
    </div>
    <p class="ac-hint">Draw facing right. Standing and running loop. Jump and fall hold their last pose. Drawings use Ink and Color. Light table actions include visible backgrounds. Check each cutout before sharing.</p>
    <p class="ac-hint">Each save keeps these exact actions. Choose Studio runner to clear them. Level JSON carries only the map and movement.</p>
  </div>`;
}
function editor(base,{crew,saved,casting},e,stealth,shooter){
  const {options,brushes}=shooter?range:stealth?patrol:scroll;
  const control=key=>{
    const [title,list]=options[key];
    return `<label>${e(title)}<select data-lv-setting="${key}">${list.map(item=>`<option>${e(item)}</option>`).join('')}</select></label>`;
  };
  return `<aside class="lv-inspector" data-lv-design>
    <div class="lv-row" aria-label="Level controls">
      <button data-lv-tab="paint" aria-pressed="true">Paint</button>
      <button data-lv-tab="motion" aria-pressed="false">${shooter?'Aiming':stealth?'Detection':'Movement'}</button>
      ${casting?'<button data-lv-tab="player" aria-pressed="false">Player</button>':''}
      <button data-lv-tab="route" aria-pressed="false">Route</button>
    </div>
    <div data-lv-panel="paint">
      <h2>Brush</h2>
      <div class="lv-brushes">
        ${Object.entries(brushes).map(([brush,[title]])=>`<button data-lv-brush="${brush}" aria-pressed="false">
          <span aria-hidden="true">${e((shooter?range.icons:stealth?stealthIcons:({'#':'▰','=':'━','~':'↔','+':'⇧','*':'✦','!':'▲',F:'⚑','@':'◉',G:'◈','.':'×',' ':'↶'}))[brush])}</span>${e(title)}
        </button>`).join('')}
      </div>
      <p class="ac-hint" data-lv-tip></p>
      <div class="lv-row">
        <label><input type="checkbox" checked data-lv-grid> Grid</label>
        <label><input type="checkbox" data-lv-arc${stealth||shooter?' checked':''}> ${shooter?'Starting view':stealth?'Sight lines':'Jump guide'}</label>
        ${stealth?'<label><input type="checkbox" data-lv-noise> Footstep range</label>':''}
      </div>
    </div>
    ${casting?playerTools(base):''}
    <div data-lv-panel="motion" hidden>
      ${shooter?rangeControls(control):stealth?patrolControls(control):`<h2>Run &amp; jump</h2>
      <div class="ac-fields">${['pace','lead','rise','apex','edge','buffer'].map(control).join('')}</div>
      <p data-lv-distance></p>
      <button data-lv-guide>Show jump guide</button>
      <p class="ac-hint">Each frame is 1/60 second. Late jump gives time after leaving a ledge. Early press remembers a jump just before landing. The guide starts at the selected square. It assumes full speed, a held jump and no obstacles.</p>`}
    </div>
    <div data-lv-panel="route" hidden>
      <h2>Starting route</h2>
      ${control('route')}${control(shooter?'heading':stealth?'guards':'flags')}${control('theme')}
      <p class="ac-hint">${shooter?'Paint and markers stay when you change arena. Use Restore to reveal a tile from the original layout.':stealth?'Paint stays when you change floor plans. Markers take priority. Place a marker on another to swap them. Restore a tile to uncover the starting layout.':'Paint stays on top when you change the route or flags. Restore a tile to uncover the route. The gate and start keep their positions.'}</p>
      <button data-lv-clear>Clear my paint</button>
      <div class="lv-row">
        <button data-lv-export>Level JSON ↓</button>
        <button data-lv-import>Import JSON</button>
        <input type="file" accept=".json" data-lv-file hidden>
      </div>
      <p class="ac-hint">JSON keeps layout and movement. Import clears level credits.${casting?' Player choices stay in place.':''} You can undo the change.</p>
    </div>
    ${crewPanel(crew,saved,base,e,{object:'level',back:'See level'})}
    ${crew&&!crew.runs.length?`<a href="${base}/workspace/${crew.id}#team-work">Check the crew’s proposals →</a>`:''}
  </aside>`;
}

function setTools({saved,canPin,model},path,base,e){
  if(!saved)return '';
  const ready=canPin&&model?.pinned;
  const casting=saved.questCast&&questRoles.filter(role=>saved.questCast[role]);
  return `<section data-lv-set class="lv-deliver" aria-label="Use this level as a film set">
    <div class="lv-row">
      ${canPin||!model?`<a href="${path}/${saved.id}/scenery.glb" data-lv-glb download>3D set · GLB ↓</a>`:''}
      ${canPin&&!ready?`<button data-lv-pin>${model?'Pin set again':'Keep set in Library'}</button>`:''}
      <a data-lv-stage href="${base}/film-stage?level=${saved.id}"${ready?'':' hidden'}>Open on Film stage →</a>
    </div>
    ${saved.genre==='quest'?`<div data-lv-film-cast${ready?'':' hidden'}>
      <label>Film at<select data-lv-stop>${quest.places.map(k=>`<option value="${k}">${e(saved.data[k])}</option>`).join('')}</select></label>
      <p>Try a street-level shot. ${casting?.length?'A hero brings the ally or keeper. The keeper brings a hero. Partners need different performances.':''}</p>
      <div class="lv-row"><a data-lv-film-as="" href="${base}/film-stage?level=${saved.id}&amp;stop=town">Film a stand-in →</a>
        ${(casting??[]).map(role=>`<a data-lv-film-as="${role}" href="${base}/film-stage?level=${saved.id}&amp;stop=town&amp;role=${role}">Film the ${role} →</a>`).join('')}</div>
    </div>`:''}
    <p class="ac-hint" data-lv-set-status>${canPin||!model?'The model keeps the scenery and markers at their starting positions. Gameplay stays in the game.':'Enable your private Library to open the saved set.'}</p>
  </section>`;
}

function delivery(view,path,base,e){
  const {saved,built,canBuild}=view;
  if(!saved)return '';
  return `<section data-lv-deliver class="lv-deliver" aria-label="Export the saved level">
    <div class="lv-row">
      ${saved.genre==='quest'?`<a href="${base}/parties/quest/${saved.id}">Play together · 2–4 seats →</a>`:''}
      <a data-lv-html href="${path}/${saved.id}/play.html" download>Offline game ↓</a>
      <a data-lv-kit href="${path}/${saved.id}/course.zip" download>Web + Godot project ↓</a>
      ${view.canPin?`<a href="${base}/titles?level=${saved.id}">Design a start screen →</a>`:''}
      <div class="lv-row" data-lv-review${built?'':' hidden'}>
        <a data-lv-film href="${base}/revisions/${built??''}/cinematics">Add a film scene →</a>
        <a data-lv-canvas href="${base}/canvas?revision=${built??''}">Review on Canvas →</a>
        <a data-lv-desktop href="${base}/revisions/${built??''}/play#desktop-game">Build a desktop game</a>
        <a data-lv-web href="${base}/revisions/${built??''}/play#web-game">Build for the Web with Godot</a>
        <a data-lv-revision href="${base}#revision-${built??''}">Revision and release</a>
      </div>
      ${canBuild&&!built?`<form class="lv-row" data-lv-build method="post">
        <label><span class="sr-only">Revision name</span><input maxlength="80" data-lv-label required value="Level · v${saved.version}"></label>
        <button type="submit">Build for review</button>
      </form>`:''}
    </div>
    <p class="ac-hint" data-lv-delivery>${saved.genre==='quest'?'The quest includes your character names, all dialogue and outcomes, roads and rules. Progress is separate.'+(saved.questCast?' The browser game and Godot kit include the selected appearances. The kit includes reusable 3D models. Review permissions before sharing.':''):saved.genre==='life'?'The game includes the household rules and both character names. Play progress is separate.':saved.actor?Object.values(saved.actor).some(id=>id?.startsWith('take.'))?'The game includes your layout, movement and visible pictures, including any background left in the sprite.':'The game includes your layout, movement and the visible player drawings.':'The game includes your layout and movement.'}${saved.sounds?.length?' Exports include each assigned stereo recording in full and its event caption. Check voice permission, rights and credits.':''}${saved.playHints?.length?' Players can see all assigned hints.':''} Your draft name, team and notes stay private.</p>
  </section>`;
}

import {canvasSettings} from './canvas-settings.mjs';
import {photoPage} from './photo-page.mjs';

export function levelContent({project,view,portable=false},e){
  if(view.trial&&!portable){
    const play=levelContent({view:{data:view.data,art:view.art,rehearsal:true},portable:true},e);
    return trialContent('/studio/projects/'+project.id,view.trial,play,e);
  }
  if(view.performance&&!portable)return playerContent(project,view.performance,e);
  const base=portable?'':'/studio/projects/'+project.id,path=base+'/levels';
  const {saved,data,crew,history}=view;
  const rpg=data.genre==='quest',island=data.genre==='voxel',home=data.genre==='life',stealth=data.genre==='stealth',shooter=data.genre==='shooter';
  const {pack}=rpg?quest:island?voxel:home?life:shooter?range:stealth?patrol:scroll;
  const current=!saved||saved.latest===saved.id;
  const config=portable?pack(data):{data,travelers:view.travelers,casting:view.casting,fromDrawing:view.fromDrawing,previous:saved?.id??null,workflow:crew?.id??null,credits:saved?.credits??[],
    offers:crew?.runs.flatMap(row=>row.people.flatMap(person=>person.settings))??[]};
  return `<section class="ac lv${portable?' lv-portable':''}" inert data-lv-game="${e(JSON.stringify(config))}" data-project="${base}"${!portable&&view.canPin?' data-level-photo':''}${portable&&view.art?' data-lv-art="'+e(JSON.stringify(view.art))+'"':''}>
    ${portable?(view.rehearsal?'':rpg?'<h1>Branching quest</h1>':island?'<h1>Island trail</h1>':home?'<h1>Household</h1>':shooter?'<h1>Beacon run</h1>':stealth?'<h1>Night watch</h1>':'<h1>Crossing</h1>'):`<header class="ac-head">
      <div>
        <div class="ac-links">
          ${view.back?'':
            view.rehearsalSource?`<a href="${base}/canvas">← Canvas</a>`:view.hints?`<a href="${base}/idea">← My idea</a>`:''}
          <a href="${base}/workspace">← Workspace</a>
          <a href="${base}/workspace${crew?'/'+crew.id:rpg?'?job=quest':island?'?job=voxel':home?'?job=life':shooter?'?job=shooter':stealth?'?job=stealth':'?job=scroll'}">${crew?'Crew replies':rpg?'Quest team':island?'Island team':home?'Household team':shooter?'First-person team':stealth?'Stealth team':'Platformer team'}</a>
          ${rpg?'':`<a href="${path}?genre=quest">New RPG quest</a>`}
          ${rpg||island||home||stealth||shooter?`<a href="${path}">New platformer</a>`:''}
          ${stealth?'':`<a href="${path}?genre=stealth">New stealth level</a>`}
          ${shooter?'':`<a href="${path}?genre=shooter">New first-person level</a>`}
          ${island?'':`<a href="${path}?genre=voxel">New voxel island</a>`}
          ${home?'':`<a href="${path}?genre=life">New household</a>`}
          <a href="${base}/workspace/challenge?genre=racing">Racing, puzzles &amp; more →</a>
          ${view.projectColor||saved?.color?'':`<a href="${base}/look" target="_blank" rel="noopener">Look Studio ↗</a>`}
          <a href="#level-versions" data-lv-versions>Versions</a>
        </div>
        <h1>Level Studio${rpg?' · RPG quest':island?' · Voxel island':home?' · Household':shooter?' · First person':stealth?' · Stealth':''}</h1>
      </div>
      <div class="ac-save">
        <label><span class="sr-only">Level name</span><input data-lv-name maxlength="80" dir="auto" value="${e(data.title)}"></label>
        ${current?`<button class="ac-main" data-lv-save>${saved?'Save v'+(saved.version+1):'Save level'}</button>`:''}
        ${saved?'<button data-lv-fork>Save as new</button>':''}
      </div>
    </header>
    <div class="ac-status">
      ${keepWithPiece(view.back,e)}
      <span data-lv-status role="status">${saved?'Saved privately · v'+saved.version:'Private draft'}</span>
      ${current?'':`<a href="${path}/${saved.latest}">Open latest</a>`}
      ${saved?.previous?`<a href="${path}/${saved.previous}">Earlier version</a>`:''}
      ${saved?.copied?`<a href="${path}/${saved.copied}">Copied from</a>`:''}
      <span role="alert" data-lv-error></span>
      ${view.hints?`<span data-lv-hints>${view.hints.length?'Suggested starting settings · '+e(view.hints.join(' / ')):'Starter layout · change any setting'}</span>`:''}
    </div>`}
    ${portable?'':canvasSettings(view.canvas,path,e)}
    ${portable?'':directionPanel(view,base,e)}
    ${colorPanel(view,portable,e,base)}
    ${cueControls(view,base,portable,e)}
    ${hintControls(view,portable,e)}
    ${rpg||island||home?(rpg?questPage:island?islandPage:householdPage)(view,base,e,portable,portable?'':setTools(view,path,base,e)+delivery(view,path,base,e)):`<div class="lv-body">
      <div class="lv-scene">
        ${portable?'':`<div class="lv-row lv-between" data-lv-toolbar>
          <div class="lv-row"><button data-lv-start class="ac-main">Play level ▶</button>
            ${stealth?'<button data-lv-watch>Watch patrol</button>':''}
            <button data-lv-test>${shooter?'Rehearse course':stealth?'Find a quiet route':'Find a route'}</button>
            <button data-lv-undo disabled>Undo</button><button data-lv-redo disabled>Redo</button></div>
          <span class="ac-hint" data-lv-position></span>
        </div>`}
        ${portable?'':`<div data-lv-finding class="lv-row lv-between" hidden>
          <p role="status" data-lv-progress></p>
          <div class="lv-row">
            <button data-lv-show>Watch route</button>
            <button data-lv-locate>${shooter?'See last tile':stealth?'See last safe tile':'See last landing'}</button>
            ${stealth?'<label data-lv-path-choice hidden><input type="checkbox" data-lv-path checked> Show route</label>':''}
          </div>
        </div>`}
        ${shooter?'<div class="rg-scene"><canvas width="960" height="560" data-rg-view aria-hidden="true" hidden></canvas>':''}
        <canvas width="960" height="560" tabindex="0" data-lv-screen data-ac-canvas aria-label="${shooter?'First-person beacon course':stealth?'Top-down stealth level':'Side-scrolling level'}"
          aria-describedby="${portable?'lv-keys':'lv-help'}"></canvas>
        ${shooter?'</div><p role="alert" data-rg-error></p>':''}
        ${shooter?rangeTransport(portable):transport(portable,stealth)}
        ${portable?`<div class="lv-row">
          <button data-lv-find>Find a practice run</button>
          <button data-lv-watch hidden></button>
          <button data-lv-own hidden>Play from start</button>
          <span data-lv-report role="status" class="ac-hint"></span>
        </div>`:''}
        ${portable?'':`${shooter||stealth?'':`<canvas class="lv-strip" width="640" height="82" data-lv-map aria-label="Overview of the entire level"></canvas>`}
        <div data-lv-navigate>
          ${shooter||stealth?'':`<label>View <input aria-label="Scroll across the level" type="range" min="0" max="40" value="0" data-lv-scroll></label>`}
          <p id="lv-help" class="ac-hint">${shooter?rangeHelp:stealth?patrolHelp:`Draw on the level. Tap the map to move the view. On the canvas use arrows and Enter to paint or Delete to erase. Hold Shift to inspect without painting.`}</p>
          <p data-lv-issue role="status"></p>
        </div>
        ${setTools(view,path,base,e)}
        ${delivery(view,path,base,e)}`}
      </div>
      ${portable?'':editor(base,view,e,stealth,shooter)}
    </div>`}
    ${portable?'':`<details id="level-versions">
      <summary>Saved levels</summary>
      <ol data-lv-history>${history.rows.map(item=>`<li><a href="${path}/${item.id}">${e(item.title)} · v${item.version} · ${item.genre==='quest'?'RPG quest':item.genre==='voxel'?'Voxel island':item.genre==='life'?'Household':item.genre==='shooter'?'First person':item.genre==='stealth'?'Stealth':'Platformer'}</a></li>`).join('')}</ol>
      ${history.before?`<button data-lv-more="${history.before}">Older levels</button>`:''}
    </details>`}
  </section>${!portable&&view.canPin?photoPage():''}${portable?'':rpg?'<script type="module" src="/quest/client.mjs"></script>':island?'<script type="module" src="/voxel/client.mjs"></script>':home?'<script type="module" src="/life/client.mjs"></script>':'<script type="module" src="/levels/client.mjs"></script>'}`;
}
