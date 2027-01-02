import {keepWithPiece} from '../production/work-page.mjs';
import {settingFields} from '../workspace/setting-fields.mjs';
import {surfaces} from './surfaces.mjs';
import {stageStyles,surfaceModes} from '../figure/stage-style.mjs';
import {totalFrames,fps} from './shots.mjs';
import {castMenu,visitMenu} from './cast.mjs';
import {tripPanel} from './trip-page.mjs';
import {landMenus,cameraMenus} from './crew.mjs';
import {lockLimit} from '../workspace/decisions.mjs';
import {crewPanel} from '../figure/crew-page.mjs';
import {landGroups,landFields,originalLand,span,duration} from './plan.mjs';

function brief(base,e,film=false){
  const menus=film?cameraMenus:landMenus;
  return `<details class="ls-ask"${film?'':' id="direction-crew"'}>
    <summary>${film?'Direct a five-person camera crew':'Direct five specialists'}</summary>
    <form method="post" action="${base}/landscape${film?'/cameras':''}" target="_blank" rel="noopener" data-ls-${film?'camera-':''}brief="${e(JSON.stringify(menus))}" data-limit="${lockLimit}">
      ${settingFields(menus,e,{prefix:film?'ls-camera-':'ls-',
        placeholder:film?'Glide low over the shoreline and hold the horizon as we turn.':'A storm clears over a pine forest. Catch breaking waves at sunrise.',
        steps:film?'Direction → Storyboard → Lenses → Camera move → Editing':'Terrain → Weather → Wind → Water → Foliage'})}
      <p>Everyone receives the brief and fixed settings. Review the proposed handoffs before sending. ${film?'No image or landscape data is sent. Open a saved version with this crew when the replies are ready.':'Your current view stays here.'}</p>
      <button type="submit" class="action">Save and review crew ↗</button>
      <a href="${base}/workspace?job=${film?'flyover':'habitat'}" target="_blank" rel="noopener">Customize assignments ↗</a>
    </form>
  </details>`;
}

function versions(saved,history,apply,base,e){
  const path=base+'/landscape/';
  const latest=saved&&saved.id!==saved.latest;
  const link=(id,title)=>`<a href="${path}${e(id)}" target="_blank" rel="noopener">${title} ↗</a>`;
  const total=history.rows.length+(history.before?'+':'');
  return `<div class="ls-project">
    <div class="ls-title" data-guide-clear>
      <label>Landscape title<input data-ls-title maxlength="84" required value="${e(saved?.title??'')}" placeholder="Name this landscape"></label>
      <button type="button" class="action" data-ls-pin${latest?' disabled':''}>${saved?'Save v'+(saved.version+1):'Save to project'}</button>
      ${saved?'<button type="button" class="quiet" data-ls-copy>Save a copy</button>':''}
    </div>
    <p data-ls-feedback role="status" hidden></p>
    ${saved?`<p class="ls-meta">
      <strong>v${saved.version}</strong>
      <a href="${path}${saved.id}/play.html" download>Download playable v${saved.version}</a>
      ${saved.data.shots?.length?`<a href="${path}${saved.id}/opening.html" download>Download with opening · ${totalFrames(saved.data.shots)} frames</a>`:''}
      ${saved.credits.length?`<span>${saved.credits.length} credited ${saved.credits.length===1?'setting':'settings'}</span>`:''}
      ${saved.previous?link(saved.previous,'Previous'):saved.copied?link(saved.copied,'Copied from'):''}
      ${latest?'Earlier version. Save a copy to branch. '+link(saved.latest,'Latest'):''}
      ${apply&&apply!==saved.workflow&&apply!==saved.camera?.workflow?link(saved.id,'Original crew'):''}
    </p>
    <details class="ls-versions">
      <summary>Take the race offline</summary>
      <p>Includes the saved landscape, lighting, weather and time trial. Leaves the cast, visits and conversations out.</p>
      <p class="ls-meta">
        <a href="${path}${saved.id}/race.html" download>Download race</a>
        ${saved.data.shots?.length?`<a href="${path}${saved.id}/race-opening.html" download>Download race with opening · ${totalFrames(saved.data.shots)} frames</a>`:''}
      </p>
    </details>
    ${saved.data.shots?.length||saved.data.player||saved.data.visit?`<p class="muted">${saved.data.shots?.length?'Choose the opening to start with the saved shots. The plain download starts in play. ':''}${saved.data.player?'Walking downloads include your player’s appearance and motion. ':''}${saved.data.visit?'Walking downloads include the visitor’s name, appearance, playable lines and behavior.':''}</p>`:''}`:''}
    ${history.rows.length?`<details class="ls-versions">
      <summary>Project versions · ${total}</summary>
      <p>Open a version in a new tab. Your edits stay here.</p>
      <ul data-ls-list>${history.rows.map(row=>`<li>
        ${link(row.id,e(row.title)+' · v'+row.version+' · '+e(row.created_at.slice(0,16).replace('T',' '))+' UTC')}
        ${apply?link(row.id+'?from='+apply,'Try with this crew'):''}
        <a data-ls-place="${e(row.id)}" hidden target="_blank" rel="noopener">Try with this player ↗</a>
      </li>`).join('')}</ul>
      ${history.before?`<button type="button" class="quiet" data-ls-older="${e(history.before)}">Earlier versions</button>`:''}
    </details>`:''}
  </div>`
}

function release(saved,built,suggestion,canBuild,base,e){
  if(!saved||(!canBuild&&!built))return '';
  const id=e(built?.id??'');
  const shots=saved.data.shots;
  return `<details class="ls-exports ls-film"${built?' open':''}>
    <summary>Make v${saved.version} a playable film</summary>
    <p>Cut to a Library scene during a walk or race. Try a takeoff, a route stop or the moment you cross the finish line.</p>
    ${built?`<p data-ls-started>${built.race?'Time trial':'Walk'} · ${built.opening?'Starts with your saved camera opening.':'Starts in play.'} Save a copy to change the game or its start.</p>`:
      `<form data-ls-release method="post" class="ls-title">
      <label>Private revision name<input required maxlength="80" name="label" value="${e(suggestion)}"></label>
      <label>How play begins
        <select name="start">
          <option value="play">Walk now</option>
          ${shots?.length?`<option value="opening">Opening → walk · ${totalFrames(shots)} frames</option>`:''}
          <option value="race">Race now</option>
          ${shots?.length?`<option value="race-opening">Opening → race · ${totalFrames(shots)} frames</option>`:''}
        </select>
      </label>
      <button type="submit" class="action">Build for review</button>
    </form>
    <p class="muted">This saves a private browser game. Each saved version has one build. The race uses a hovercraft and leaves out the cast. ${saved.data.player?'Walking includes the player’s appearance and motion. ':''}${saved.data.visit?'Walking includes the selected character’s appearance, name, playable lines and behavior. ':''}The playable file leaves out take names, your title, discussion and team credits. Scene choices come next.</p>`}
    <div class="ls-actions" data-ls-review${built?'':' hidden'}>
      <a data-ls-film href="${base}/revisions/${id}/cinematics">Add a film scene →</a>
      <a data-ls-canvas href="${base}/canvas?revision=${id}">Review on Canvas →</a>
      <a data-ls-revision href="${base}#revision-${id}">Revision and release →</a>
    </div>
    <p data-ls-build-status role="status"></p>
  </details>`;
}

function moviePanel(saved,printing,film,e){
  if(!saved?.data.shots)return '';
  const frames=totalFrames(saved.data.shots);
  return `<section class="ls-movie" data-ls-movie="${e(JSON.stringify(film??null))}" aria-label="Landscape movie">
    <h2>Film · saved v${saved.version}</h2>
    <p class="ls-meta">${frames} frames · 24 fps · 1280 × 720 · Silent MP4</p>
    <p data-movie-how>Render these saved shots into your Library. Save any new changes as a version first.</p>
    <video controls playsinline preload="metadata" data-movie-player aria-label="Rendered landscape movie" hidden></video>
    <div class="ls-match" data-movie-match hidden data-guide-clear>
      <div class="ls-shot-strip" role="group" aria-label="Jump to a shot">
        ${saved.data.shots.map(({frames},i)=>`<button type="button" data-movie-shot="${i}" aria-label="Start of shot ${i+1}, ${frames} frames" disabled>Shot ${i+1}<span>${Number((frames/fps).toFixed(2))} s</span></button>`).join('')}
      </div>
      <div class="ls-actions">
        <button type="button" data-movie-prev aria-label="Previous movie frame" disabled>−1</button>
        <input type="range" min="1" max="${frames}" step="1" value="1" aria-label="Movie frame" data-movie-seek disabled>
        <button type="button" data-movie-next aria-label="Next movie frame" disabled>+1</button>
      </div>
      <div class="ls-cue">
        <span data-movie-position></span>
        <button type="button" class="action" data-movie-enter disabled>Step into this frame</button>
      </div>
      <div class="ls-review-links">
        <a data-movie-ask target="_blank" rel="noopener" hidden>Ask about control</a>
        <a data-movie-notes target="_blank" rel="noopener" hidden>Frame notes</a>
      </div>
      <div class="ls-movie-files">
        <a data-movie-handoff download hidden>Download playable</a>
        <a data-movie-download download hidden>Full MP4 ↓</a>
      </div>
      <p>The playable file gives you control at this picture. It includes scenery only. Your full movie stays intact.</p>
      <details class="ls-suggestions" data-movie-suggestions>
        <summary>Crew replies</summary>
        <p role="status" data-movie-feedback></p>
        <div data-movie-results></div>
        <button type="button" class="quiet" data-movie-refresh>Refresh replies</button>
      </details>
    </div>
    <div class="ls-actions">
      ${printing?'<button type="button" class="action" data-movie-print>Render MP4</button>':!film?
        '<p>Enable the local Library and film renderer to make a movie.</p>':''}
      <button type="button" class="action" data-movie-pin hidden>Pin this movie again</button>
      <button type="button" class="quiet" data-movie-cut hidden>Start a cut from these shots</button>
      <a data-movie-edit hidden>Open cut →</a>
    </div>
    <p role="status" data-movie-state></p>
  </section>`;
}

function cameraDirections(moves,saved,base,e){
  if(!moves)return '';
  const items=moves.runs.flatMap(row=>row.people.flatMap(person=>person.settings));
  return `<section class="ac ls-crew" data-ls-camera-team="${e(JSON.stringify(items))}" data-project="${base}" aria-label="Camera crew">
    <h2>Camera plan</h2>
    <p class="ac-hint">Try one suggestion or the group. You can bring this plan to another landscape through Project versions.</p>
    ${crewPanel(moves,saved?.camera,base,e,{object:'camera plan',back:'See camera settings'})||
      `<p>Waiting for camera choices. <a href="${base}/workspace/${moves.id}">Review camera assignments →</a></p>`}
    <p data-ls-camera-settings aria-live="polite"></p>
    <button type="button" class="action" data-ls-try-move data-ac-canvas>Frame this move</button>
    <p class="ac-hint">Change the plan or add the move in the preview. Credits stay with this setup. Each recorded shot keeps its own camera marks.</p>
  </section>`;
}

function landFinish(base,e){
  return `<section class="ls-grade" data-guide-clear aria-label="Landscape look">
    <div class="ls-graderow">
      <label class="ls-gradekey">Look
        <select data-ls-style>
          <option value="">Natural light</option>
          <option value="pinned" hidden></option>
          <option value="project" hidden></option>
          <option value="palette" hidden>Recipe palette</option>
          ${Object.entries(stageStyles).map(([key,name])=>`<option value="${key}">${e(name)}</option>`).join('')}
        </select>
      </label>
      <canvas class="ls-palette" data-ls-palette width="125" height="18" hidden aria-hidden="true"></canvas>
      <button type="button" class="quiet" data-ls-compare aria-pressed="false" hidden>Split view</button>
      <a href="${base}/look" target="_blank" rel="noopener">Look Studio ↗</a>
    </div>
    <div data-ls-finish hidden>
      <div class="ls-graderow ls-finish-row">
        <label>Finish
          <select data-ls-texture>${Object.entries(surfaceModes).map(([key,name])=>`<option value="${key}">${e(name)}</option>`).join('')}</select>
        </label>
        <label>Mix <input type="range" min="0" max="100" data-ls-mix><output data-ls-percent>100%</output></label>
      </div>
      <p class="muted" data-ls-treatment role="status"></p>
    </div>
  </section>`;
}

export function landscapeContent({project,draft,back,crew,moves,cast=[],playerId,meetings=[],visitId,saved,history,apply,built,suggestion,canBuild,canBlend,printing,film,projectStyle},e){
  const source={...(draft&&{opening:{land:draft.land,surface:draft.surface,travel:draft.travel}}),
    meetings:meetings.map(({id,spec})=>({id,spec})),players:cast.map(row=>row.player),projectStyle,id:saved?.id,workflow:crew?.id,apply,data:saved?.data,credits:saved?.credits??[],
    ...(moves&&{moves:{workflow:moves.id,choices:saved?.camera?.choices,credits:saved?.camera?.credits??[]}})};
  const base='/studio/projects/'+e(project.id);
  const offers=crew?.runs.flatMap(run=>run.people.flatMap(person=>person.settings))??[];
  const surface=`<label>Ground and canopy<select data-ls-surface>
    ${Object.entries(surfaces).map(([id,title])=>`<option value="${id}">${e(title)}</option>`).join('')}
  </select></label>`;
  const field=key=>{
    const [title,values]=landFields[key];
    return `<label>${title}${values
      ?`<select data-land-key="${key}">${Object.entries(values).map(([id,name])=>
        `<option value="${id}"${id===originalLand[key]?' selected':''}>${name}</option>`).join('')}</select>`
      :`<span class="ls-seed"><input type="number" inputmode="numeric" min="0" max="2147483647" step="1" value="${originalLand.seed}" data-land-key="seed" required>
          <button type="button" class="quiet" data-ls-vary>Shuffle</button></span>`}</label>`;
  };
  return `<section class="ls" inert data-ls-source="${e(JSON.stringify(source))}" data-landscape="${e(JSON.stringify(offers))}" data-project="${base}">
    <div class="ls-head">
      <div>${back?`<a class="back" href="${e(back.link)}">← Production plan · v${back.version}</a>`:
        `<a class="back" href="${base}/content">← Content Studio</a>`}
        <h1>Landscape</h1></div>
      <div class="ls-actions">
        <input hidden type="file" accept=".json,application/json" data-ls-file>
        <button type="button" class="quiet" data-ls-open>Open recipe</button>
        <button type="button" class="quiet" data-ls-save>Save recipe</button>
      </div>
    </div>
    ${draft?`<div class="ls-start" data-guide-clear>
      <b>First pass · 4 seconds</b>
      <span>${e(draft.summary)}</span>
      <small>Your opening has two editable shots. Try the cut, then steer ${draft.drive?'through the first gate':'to the first gold stop'}. Save a project version to keep it.</small>
    </div>`:''}
    <div class="ls-grid">
      <div class="ls-main">
        <div class="ls-view">
          <canvas width="1152" height="648" tabindex="0" data-ls-screen data-ac-canvas aria-label="Landscape view" aria-describedby="ls-help">3D landscape</canvas>
          <div class="ls-bug"><span data-ls-label></span> · ${span} m</div>
          <p data-ls-fallback hidden>3D needs WebGL 2. You can still edit and export the terrain and weather.</p>
        </div>
        <div class="ls-transport" data-guide-clear>
          <button type="button" class="${draft?.drive?'quiet':'action'}" data-ls-watch hidden>Watch, then play</button>
          <button type="button" class="${draft?.drive?'action':'quiet'}" data-ls-watch-race hidden>Watch, then race</button>
          <button type="button" class="quiet" data-ls-play>Play weather</button>
          <input type="range" aria-label="Weather time in seconds" min="0" max="${duration}" step=".01" value="0" data-ls-scrub>
          <span class="ls-time" data-ls-time>0.0 / ${duration} s</span>
        </div>
        ${landFinish(base,e)}
        <p class="ls-readout" data-ls-report></p>
        <div class="ls-actions" role="group" aria-label="Camera position">
          <button type="button" class="quiet" data-ls-view="vista" aria-pressed="true">Vista</button>
          <button type="button" class="quiet" data-ls-view="water" aria-pressed="false">Low</button>
          <button type="button" class="quiet" data-ls-view="survey" aria-pressed="false">Above</button>
          <button type="button" class="action" data-ls-trip>Step inside</button>
          <button type="button" class="${draft?.drive?'action':'quiet'}" data-ls-race>Race this landscape</button>
          <button type="button" class="quiet" data-ls-direct>Plan camera moves</button>
          <button type="button" class="quiet" data-ls-still>Save frame</button>
        </div>
        ${castMenu(base,cast,playerId,e)}
        ${visitMenu(base,meetings,visitId,e)}
        <p class="muted" data-ls-shots>Step inside to frame a camera move or cut between views.</p>
        ${keepWithPiece(back,e)}
        ${versions(saved,history,apply,base,e)}
        ${moviePanel(saved,printing,film,e)}
        <p class="muted" id="ls-help">Drag or use arrow keys to orbit. Pinch or press + / − to zoom. Above shows the export boundary.</p>
      </div>
      <div class="ls-desk">
        ${cameraDirections(moves,saved,base,e)}
        ${crew?`<div class="ac ls-crew" data-ls-land-team>
          ${crewPanel(crew,saved,base,e,{object:'landscape',back:'See landscape'})||
            `<p>Waiting for landscape directions. <a href="${base}/workspace/${crew.id}">Review this workflow →</a></p>`}
          ${offers.length?'<p class="ac-hint">Recipe files contain settings, a camera position and shots. Credits stay here.</p>':''}
        </div>`:''}
        ${brief(base,e)}
        ${brief(base,e,true)}
        <div class="ls-tabs" role="group" aria-label="Edit landscape">
          ${landGroups.map(([name],i)=>`<button class="quiet" type="button" data-ls-tab="${name}" aria-controls="ls-${name}" aria-pressed="${i===0}">${name}</button>`).join('')}
        </div>
        ${landGroups.map(([name,keys],i)=>`<div id="ls-${name}" class="ls-inputs" data-guide-clear${i?' hidden':''}>${keys.map(field).join('')}${name==='Terrain'?surface:''}</div>`).join('')}
        <p class="ls-tip" data-ls-tip></p>
      </div>
    </div>
    ${tripPanel(e)}
    <p data-ls-notice role="status">Save to this project to keep team credits. A recipe shares only the landscape, camera and time.</p>
    ${saved?`<p class="ls-stage"><a href="${base}${saved.data.player?'/actors/'+saved.data.player.id+'/stage':'/film-stage'}?landscape=${saved.id}" target="_blank" rel="noopener">Film here with actors ↗</a> · Uses saved version ${saved.version}${saved.data.player?' with your player as the lead':''}. Adjust the route stop and camera in Film stage.</p>`:''}
    ${release(saved,built,suggestion,canBuild,base,e)}
    <details class="ls-exports"><summary>Export to Blender, Godot or another engine</summary>
      <div class="ls-output-options">
        <label>Vegetation
          <select data-ls-layout>
            <option value="groves">Group in 64 m patches</option>
            <option value="individual">Move each plant separately</option>
            <option value="bare">Leave plants out</option>
          </select>
        </label>
        <p class="muted" data-ls-snow-export hidden>Snow follows the camera in Blender and Godot. In Blender, select Snowfall to change the amount, wind or flake size. Include shots to see it move.</p>
        <label class="ls-intro"><input type="checkbox" disabled data-ls-opening><span data-ls-opening-label>Record camera shots to include them in Blender or Godot.</span></label>
      </div>
      <div class="ls-destination">
        <div><h3>Edit in Blender</h3>
          <p>${canBlend?'Your Studio host builds the file. The kit also includes the model and build script.':'Build an editable scene on a machine with Blender. Extract the kit and follow README.md.'}</p></div>
        <div class="ls-out-buttons">
          ${canBlend?'<button type="button" class="action" data-ls-native>Build in Blender · .blend</button>':''}
          <button type="button" class="quiet" data-ls-blender>Blender scene kit · ZIP</button>
        </div>
      </div>
      <div class="ls-destination">
        <div><h3>Play in Godot</h3><p>Start with a camera sequence or walk straight into the world. Includes collisions, weather and waves.</p>
          <label class="ls-intro"><input type="checkbox" data-ls-send-player disabled><span>Include the selected player and six animated actions</span></label>
        </div>
        <div class="ls-out-buttons"><button type="button" class="quiet" data-ls-godot>Playable Godot project · ZIP</button></div>
      </div>
      <div class="ls-destination">
        <div><h3>Use another editor</h3><p>A static 512 m square with ground colors, separate water and the overview camera. One unit is one metre.</p></div>
        <div class="ls-out-buttons"><button type="button" class="quiet" data-ls-model>Download 3D scene · GLB</button></div>
      </div>
      <p data-ls-model-status role="status"></p>
      <p data-ls-dim></p>
      <div class="ls-actions">
        <button type="button" class="quiet" data-ls-height>16-bit heightmap</button>
        <button type="button" class="quiet" data-ls-weather>Weather timeline</button>
        <a href="${base}/content/environment">Weather and water →</a>
        <a href="${base}/content/terrain?source=procedural">Geographic terrain →</a>
      </div>
      <p class="muted">The PNG stores elevation. The timeline stores wind, current, waves, visibility and rain for Weather and water. Keep the recipe to restore falling snow. Distant scenery, the sky, live lighting, effects and the project look stay in Studio.</p>
    </details>
  </section><script type="module" src="/landscape/client.mjs"></script>`;
}
