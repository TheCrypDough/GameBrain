import {measureStops} from './stage-scout.mjs';
import {views} from './stage.mjs';

export function stageAssignment({base,url,record,assignments,chosen},e){
  if(!record)return `<p class="sc-help">Save a scene to ask the film crew about a specific shot.</p>`;
  return `<details class="sc-ask" data-fs-team>
    <summary data-fs-ask>Direct this shot with the crew</summary>
    <label id="direction-crew" tabindex="-1">Department
      <select data-fs-department>
        ${record.plan.site?'<option value="scouting">Location crew · exterior and shot</option>':''}
        <option value="coverage">Camera crew · this shot</option>
        <option value="soundscape">Sound effects · this shot</option>
        <option value="staging">Scene design · light, motion and color</option>
        ${record.plan.sound?'<option value="dubbing">Voice and lip sync · focus lines</option>':''}
      </select>
    </label>
    <p data-fs-description></p>
    <p>The team receives settings, cues and your note. You decide when to send the work.</p>
    <label class="fs-blender-media" data-fs-focus-attachment hidden>
      <input type="checkbox" data-fs-focus-include><span>Include this reading · <span data-fs-focus-label></span></span>
    </label>
    <label>What should the audience notice?
      <input type="text" maxlength="132" data-fs-note placeholder="Optional direction">
    </label>
    <button data-fs-prepare>Prepare crew brief</button>
    ${assignments.length?`<ol>${assignments.map(a=>`<li><a href="${url}/${record.id}/crew/${a.workflow}">${a.team==='scouting'?'Location · Shot '+(a.shot+1):a.team==='soundscape'?'Sound cue · Shot '+(a.shot+1):a.team==='dubbing'?'Voice direction':a.team==='staging'?'Scene design':'Review shot '+(a.shot+1)} · ${e(a.note||(a.team==='scouting'?'Outdoor staging':a.team==='soundscape'?'New effect':a.team==='dubbing'?'Focus lines':a.team==='staging'?'From shot '+(a.shot+1):'Camera and timing'))}</a></li>`).join('')}</ol>`:''}
  </details>
  ${chosen?`<details class="sc-credits" data-fs-credits>
    <summary>Shot ${chosen.shot+1} · ${chosen.credits.length} credited choices</summary>
    <a href="${url}/${chosen.previous}">Original scene</a> · <a href="${base}/workspace/${chosen.workflow}">Crew discussion</a>
    <ol>${chosen.credits.map(c=>`<li><strong>${e(c.label)}</strong> · ${e(c.text)}<br>${e(c.held?'Creator':c.name)}</li>`).join('')}</ol>
  </details>`:''}`;
}

export function stageDesk(desk,base,workflow,e){
  if(!desk)return '';
  const {link,retained,candidates,dubbing,effects,scouting}=desk;
  const review=c=>base+'/actors/'+c.take+'/stage/'+c.scene+'/crew/'+workflow;
  return `<div class="ws-next">
    ${link?`<a class="ws-run" data-ws-stage href="${review(link)}">Review scene ${link.number} · ${scouting?'Location · Shot '+(link.shot+1):effects?'Sound cue · Shot '+(link.shot+1):dubbing?'Voice direction':link.team==='staging'?'Scene design':'Shot '+(link.shot+1)} →</a>
      <p>After the team replies, compare its choices on the original performance and keep the version you prefer.</p>`:
    `<details><summary>Try replies on a saved scene</summary>
      <p>${scouting?'Choose a saved landscape performance and a shot. Replies from a general brief have no measurements for this scene.':effects?'Choose a saved scene with room for another cue. Select the shot and compare the new sound in place.':dubbing?'Choose a scene with dialogue, or record a line on Film stage to hear the suggestions.':'This request has no assigned shot. Choose a scene, then select a shot in the review.'}</p>
      ${candidates.map(c=>`<p><a data-ws-stage href="${review(c)}">${c.title?e(c.title)+' · ':''}${e(c.name)} v${c.version} · Scene ${c.number} →</a></p>`).join('')}
      <p><a href="${base}/film-stage?crew=${workflow}">Try replies on another scene →</a></p>
    </details>`}
    ${retained.map(c=>`<p><a href="${base}/actors/${c.take}/stage/${c.scene}">Open saved scene ${c.number} · Shot ${c.shot+1} →</a></p>`).join('')}
  </div>`;
}

export function crewCameraContent({project,current,link,workflow,team,brief,runs},e){
  const design=team==='staging',dubbing=team==='dubbing',effects=team==='soundscape',scouting=team==='scouting';
  const base='/studio/projects/'+project.id,stage=base+'/actors/'+current.take+'/stage',original=stage+'/'+current.id;
  const desk=base+'/workspace/'+workflow;
  const survey=scouting?measureStops(current.plan.site):null;
  const config={current,design,dubbing,effects,survey,link,runs,url:original+'/crew/'+workflow,stage};
  return `<section class="ac film-stage sc-review" data-camera-review="${e(JSON.stringify(config))}" inert>
    <header class="ac-head">
      <div><div class="ac-links"><a href="${desk}">← Crew discussion</a>
        <a href="${original}">Scene ${current.number} · Original</a></div>
        <h1>${scouting?'Scout the location':effects?'Place a sound cue':dubbing?'Direct the voices':design?'Design the scene':link?'Direct shot '+(link.shot+1):'Direct a shot'}</h1>
      </div>
      <div class="ac-save">
        <button data-sc-all>Try crew choices</button>
        <button class="ac-main" data-sc-save>Save choices as new scene</button>
      </div>
    </header>
    <div class="ac-status"><span data-sc-status role="status"></span><span data-sc-error role="alert"></span></div>
    <div class="ac-desk">
      <section class="ac-preview" aria-label="${scouting?'Compare locations':effects?'Compare sound cues':dubbing?'Compare dialogue':design?'Compare scene design':'Compare cameras'}">
        <div class="fs-screen">
          <canvas data-sc-monitor width="1280" height="720" aria-label="Camera review"></canvas>
          <p data-sc-off hidden>Preview needs WebGL 2. You can review the settings and open the scene on a compatible host.</p>
        </div>
        <div class="fs-transport">
          <button data-sc-play>Play</button>
          <button data-sc-prev aria-label="Previous frame">−1</button>
          <input type="range" min="1" step="1" data-sc-time aria-label="Frame in scene">
          <button data-sc-next aria-label="Next frame">+1</button>
        </div>
        <div class="ac-under"><output data-sc-frame></output><span data-sc-length></span></div>
        <p data-sc-plane hidden></p>
        <div class="ac-save sc-switch">
          <button data-sc-original aria-pressed="true">Original</button>
          <button data-sc-compare aria-pressed="false">With choices</button>
          <button data-sc-replay>${effects?'Replay cue':dubbing?'Play dialogue':design?'Replay scene':'Replay cut'}</button>
        </div>
        <div class="sc-change" data-sc-attention hidden>
          <strong>Check the focus</strong>
          <p data-sc-attention-why></p>
          <div class="ac-save"><button data-sc-check-gaze>See the last frame</button><button data-sc-switch-focus></button></div>
        </div>
        ${effects?`<p data-sc-effect></p>
          <div class="sc-cues" data-sc-events>
            <span>Scene timing · Tap a marker to check the picture. Specialist comments are proposals.</span>
            <button data-sc-cut-frame></button>
            <button data-sc-onset hidden></button>
            ${Object.entries(current.plan.sound??{}).map(([id,line])=>`<button data-sc-voice-frame="${line.at}"
              ${line.at>=current.frames?'disabled':''}>${id.toUpperCase()} · f${line.at+1}${line.at>=current.frames?' outside scene':''}</button>`).join('')}
          </div>`:''}
        ${dubbing||effects?`<div class="ac-save sc-switch">
          <button data-sc-hear-original>Hear original</button>
          <button data-sc-hear-mix>Hear choices</button>
        </div>`:''}
        ${link?'':`<label>${dubbing?'Reference shot':design?'Start comparison at':'Target shot'}<select data-sc-target>
          ${current.plan.shots.map((shot,i)=>`<option value="${i}">Shot ${i+1} · ${shot.track?'Blender':e(views[shot.view])}</option>`).join('')}
        </select></label>`}
        ${design||dubbing?`<div class="sc-cues" data-sc-cues>
          <span>${dubbing?'Direct A and B. Numbered replies keep their settings.':'Jump to a cue'}</span>
          <button data-sc-cue="a">A</button>
          ${current.cast.length===2?'<button data-sc-cue="b">B</button>':''}
          ${dubbing?Object.keys(current.plan.sound??{}).filter(key=>key.length>1).map(key=>
            `<button data-sc-cue="${e(key)}">${e(key.toUpperCase())}</button>`).join(''):''}
          <button data-sc-start>Reference shot</button>
        </div>`:''}
        <div class="sc-change" data-sc-change hidden>
          <strong>Stage timing</strong>
          <output data-sc-delta></output>
          <button data-sc-difference></button>
        </div>
        ${scouting?`<div class="sc-change">
          <strong>Measured on this set</strong>
          <output data-sc-survey></output>
        </div>`:''}
        <p data-sc-note></p>
        <details><summary>Team brief</summary><p>${e(brief)}</p></details>
      </section>
      <section aria-label="Specialist choices">
        ${!runs.length?`<h2>Waiting for the film crew</h2>
          <p>Open the discussion to prepare or follow the handoff. Return here when the specialists have replied.</p>
          <a href="${desk}">Open crew discussion →</a> · <a href="${config.url}">Refresh replies</a>`:
        `<div class="fs-title"><h2>Proposed choices</h2><button data-sc-clear>Clear choices</button></div>
          ${runs.length>1?`<label>Team replies<select data-sc-run>${runs.map((r,i)=>`<option value="${i}">Round ${runs.length-i} · ${r.people.length} replies</option>`).join('')}</select></label>`:''}
          <div data-sc-people></div>`}
      </section>
    </div>
  </section><script type="module" src="/figure/stage-review.mjs"></script>`;
}
