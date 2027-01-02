import { trailForm } from './trail-form.mjs';
import { landings,levelOf } from './storeys.mjs';
import { surveyFloors } from './building.mjs';
import { floorRuns,roomFromScan } from './room.mjs';
import { photoForm,photoPanel } from './photo-page.mjs';
import { axes } from './align.mjs';
import { surfaces } from './plan.mjs';

const options=o=>Object.entries(o).map(([value,title])=>`<option value="${value}">${title}</option>`).join('');
function choose({source,canImport,options,base},e) {
  return `<details data-source><summary>${e(source.pin?.title??'The Orrery')} · Change capture</summary>
    <form action="${base}" method="get">
      <label>Start a new pass<select name="source">
        <option value="orrery">The Orrery · Practice</option>
        ${options.map(item=>`<option value="${item.id}" ${item.id===source.key?'selected':''}>${e(item.title)} · ${e(item.label)}</option>`).join('')}
      </select></label>
      <button>Open capture</button>
    </form>
    <p>Save your pass before changing the source. Use a Gaussian .spz, .splat or binary little-endian .ply. Up to 64 MiB and 1.5 million points.</p>
    ${canImport?`<details data-import><summary>Add my own capture</summary>
      <form action="${base}/import" method="post" enctype="multipart/form-data">
        <label>Capture file<input type="file" accept=".spz,.splat,.ply" aria-describedby="capture-formats" name="file" required></label>
        <p id="capture-formats">For SPZ, export versions 1–4 without extensions. The preview uses up to three bands of directional color. For PLY, include position, log scales, rotation, opacity and DC color.</p>
        <label>Title<input name="title" maxlength="96" required></label>
        <label>Credit<input name="credit" maxlength="200" required></label>
        <label>Rights and limits<input name="rights" maxlength="400" required></label>
        <label class="gs-confirm"><input type="checkbox" name="clear" value="yes" required>I have permission to store and study this capture privately, including recognizable people and places.</label>
        <p>The original bytes, including embedded comments, stay in the private Library under a neutral filename. Remove sensitive metadata before adding the file.</p>
        <button>Pin and open</button>
      </form></details>`:'<p>Enable Library storage on the Studio host to add a capture.</p>'}
  </details>`;
}
function walkControls(edit) {
  return `<dialog class="sp-foot" data-on-foot aria-labelledby="sp-explore-title">
    <header class="gs-row">
      <strong id="sp-explore-title">On foot</strong>
      <button data-return type="button">Return to frame</button>
    </header>
    <div class="sp-walk-layout">
      <div data-stage class="sp-stage" role="group" aria-label="Explore the scan" tabindex="0" aria-describedby="sp-guide">
        <span data-direction></span>
      </div>
      <aside>
        <div class="sp-bearing">
          <div data-pad aria-hidden="true"><span data-knob></span></div>
          <canvas width="460" height="340" data-tracker aria-label="Floor plan. The teal arrow marks your position. North is up."></canvas>
        </div>
        <p data-room-readout></p>
        <div class="gs-row" data-ride hidden></div>
        <div class="sp-step">
          <button type="button" data-look-left aria-label="Turn left">Left</button>
          <button type="button" data-ahead>Step</button>
          <button type="button" data-look-right aria-label="Turn right">Right</button>
          <button type="button" data-reset>Reset</button>
        </div>
        ${edit?`<div class="sp-views">
          <div class="gs-row">
            <button data-record type="button">Mark view</button>
            <button data-unmark type="button">Undo mark</button>
          </div>
          <button class="gs-primary" type="button" data-use-views disabled>Use marked views</button>
          <small>Two seconds per move. You can adjust the timing or undo in the editor.</small>
        </div>`:''}
        <p data-guide role="status"></p>
      </aside>
    </div>
    <p id="sp-guide">Drag to look around. Walk with the pad or WASD. Turn with Q and E. Tilt with I and K.</p>
    <p data-foot-note></p>
  </dialog>`;
}

function floorSurvey(){
  return `<dialog class="sp-survey" data-survey aria-labelledby="sp-survey-title">
    <header><div><small data-trace-where></small><h2 id="sp-survey-title">Trace walls</h2></div>
      <button type="button" data-trace-close>Cancel</button></header>
    <div class="sp-trace-layout">
      <div class="sp-trace-plan">
        <canvas data-trace-map width="760" height="660" role="img" aria-describedby="sp-trace-size"
          aria-label="Top view of this floor. North is up. Use the wall selector to review each line."></canvas>
        <div class="sp-trace-key"><span>Camera</span><span>Wall</span><span>Suggestion</span></div>
      </div>
      <div class="sp-trace-tools">
        <div class="sp-trace-options" data-trace-options>
          <label>Possible wall<select data-trace-pick></select></label>
          <div class="gs-row"><button type="button" data-trace-back aria-label="Previous wall">←</button>
            <button type="button" data-trace-next aria-label="Next wall">→</button>
            <button type="button" data-trace-zoom aria-pressed="false">Closer look</button></div>
          <p id="sp-trace-size" data-trace-size></p>
          <label>Doorway<select data-trace-gap>
            <option value="0">Solid wall</option><option value="0.9">90 cm opening</option>
            <option value="1.1">1.1 m opening</option><option value="1.6">1.6 m opening</option>
          </select></label>
          <label data-trace-slider hidden>Opening position<input data-trace-at type="range" min="0" max="100" value="50"></label>
          <p data-trace-hit role="status"></p>
          <button type="button" data-trace-keep aria-pressed="false">Keep this wall</button>
        </div>
        <p data-trace-none hidden></p>
        <details><summary>What am I seeing?</summary>
          <p data-trace-evidence></p>
          <p>Bright dots have evidence in at least three height bands. A doorway cuts a gap only in the player wall. Shelves and trees can look like walls. Check the scale, both ends and every entrance. Only walls you keep block play.</p>
        </details>
      </div>
    </div>
    <footer><span data-trace-count role="status"></span><button type="button" class="gs-primary" data-trace-use disabled>Apply to floor</button></footer>
  </dialog>`;
}

function climbControls(edit,plan) {
  if(!edit)return plan.climbs?.length?
    `<p>Violet arrows point uphill. Eye height follows the floor. ${plan.climbs.map((c,i)=>`Climb ${i+1} rises ${c.rise} m${c.steps?' in '+c.steps+' steps':' on a slope'}.`).join(' ')}</p>`:'';
  const input=(k,t,v,min,max,step='any')=>`<label>${t}<input data-climb-${k} type="number" value="${v}" min="${min}" max="${max}" step="${step}"></label>`;
  return `<details data-climbs name="draw-on-scan">
    <summary>Stairs & slopes <span data-climb-total></span></summary>
    <p>Set the rise, then tap the bottom and top on the map. Or climb from this stop to the next.</p>
    <div class="gs-grid">
      ${input('rise','Rise · m',.6,.05,30)}${input('steps','Steps · 0 for slope',0,0,160,1)}
      ${input('width','Width · m',2,.6,500)}${input('landing','Top landing · m',3,0,500)}
    </div>
    <div class="gs-row gs-small">
      <button type="button" data-climb-leg>Use this leg</button>
      <button type="button" data-climb-cancel hidden>Cancel start</button>
    </div>
    <p data-climb-instruction role="status"></p>
    <details><summary>Enter a point in metres</summary>
      <div class="gs-grid">${input('east','East',0,-500,500)}${input('north','North',0,-500,500)}</div>
      <button type="button" data-climb-point>Mark bottom</button>
    </details>
    <div data-climb-list></div>
    <p>Violet arrows point uphill. The dotted edges slope back down. Use walls along ledges. Overlaps add height. These marks move the camera and player. The capture stays as it is.</p>
    <p>Eye height is measured above the floor. Changing scale or up direction clears climbs. Undo brings them back.</p>
  </details>`;
}

function wallControls(edit) {
  return `${edit?`<details data-walls name="draw-on-scan">
    <summary>Draw player walls <span data-wall-total></span></summary>
    <p data-wall-floor hidden></p>
    <p>Tap two points on the map or enter both ends in metres. Leave a gap for a door. Close this panel to move camera stops.</p>
    <div class="gs-grid">
      <label>Wall east · m<input type="number" data-wall-east step="any" min="-500" max="500" value="0"></label>
      <label>Wall north · m<input type="number" data-wall-north step="any" min="-500" max="500" value="0"></label>
    </div>
    <div class="gs-row gs-small">
      <button type="button" data-wall-point>Start wall</button>
      <button type="button" data-wall-cancel hidden>Cancel start</button>
      <button type="button" data-wall-pop>Remove last</button>
      <button type="button" data-wall-clear>Clear walls</button>
    </div>
    <p data-wall-instruction role="status"></p>
    <p>Walls are 10 cm thick. They stay with this pass. Changing the up direction or scale clears them. Undo restores the earlier setup.</p>
  </details>`:''}
  <button type="button" data-wall-hit hidden></button>`;
}

function returnDesk(view){
  const {match,take}=view;
  if(!take)return '';
  return `<section class="sp-return" data-return-camera id="bring-camera">
    ${match?`<details data-load-camera>
      <summary>Bring back a Blender camera</summary>
      <p>In your own trusted Blender export, key the changes. In the Text Editor run <b>Return scan camera.py</b> with Alt-P. Choose the new Scan camera JSON beside the saved scene.</p>
      <label>Replace the draft camera · Undo available
        <input type="file" data-camera-file accept=".json,application/json" disabled>
      </label>
    </details>`:''}
    <p data-camera-status role="status"></p>
    <div data-from-editor hidden>
      <p>Use stops only to redraw the motion between stops and round angles. Undo restores every key.</p>
      <div class="gs-row gs-small">
        <button type="button" data-unpack-camera>Use stops only</button>
        <button type="button" data-undo-camera>Undo</button>
      </div>
    </div>
  </section>`;
}

function roomOffer({project,take,notes},e){
  if(notes[0]?.decision!=='approve')return '';
  const path='/studio/projects/'+project.id+'/places/design/layout?scan='+take.id+'&amp;review='+notes[0].id;
  const rows=floorRuns(take.plan).map(row=>{
    try{
      const {plan,doors}=roomFromScan(take.plan,row.start);
      return `<li><a href="${path}&amp;stop=${row.start}" target="_blank" rel="noopener noreferrer">${e(row.label)} ↗</a>
        · ${plan.walls.length} wall${plan.walls.length===1?'':'s'} · ${doors} door${doors===1?'':'s'}</li>`;
    }catch(error){return `<li>${e(row.label)} · ${e(error.message)}</li>`;}
  });
  if(!rows.length)return '';
  const count=new Set(take.plan.stops.map(levelOf)).size;
  let reason='';
  if(count>1){
    try{surveyFloors(take.plan,take.version);}
    catch(error){reason=error.message;}
  }
  const survey='/studio/projects/'+project.id+'/places/floors?scan='+take.id+'&amp;review='+notes[0].id;
  return `<details class="gs-more sp-trail" data-to-room>
    <summary>Build an editable room</summary>
    <p>Open a private draft for one floor. Walk it, change the architecture or download a playable kit. Your existing layout stays in history.</p>
    <ul>${rows.join('')}</ul>
    <p>Brings the walls and camera stops on that visit. The floor outline, heights and doors are estimates. The scan itself, other levels, climbs, dense camera keys and notes stay here.</p>
    ${count>1?`<h3>Keep the floors together</h3>
      ${reason?`<p>${e(reason)}</p>`:`<p>Preview all levels at their original coordinates. Try a new stairwell before saving.</p>
      <a data-link-survey href="${survey}" target="_blank" rel="noopener noreferrer">Connect the ${count} floors ↗</a>`}`:''}
  </details>`;
}

function blenderDesk({base,take,source:{pin},canBlend,notes},e,hidden){
  const review=notes[0];
  if(review?.decision!=='approve')return '';
  const guides=take.plan.walls?.length||take.plan.climbs?.length||landings(take.plan.stops).length;
  return `<details class="gs-more sp-trail" data-blender>
    <summary>Continue in Blender · v${take.version}</summary>
    <p>Open an editable camera with ${take.report.frames} keyed frames at 24 fps. Jump between stop markers. Blender starts at frame 1.</p>
    <strong data-blender-frame></strong>
    ${canBlend?`<form action="${base}/${take.id}/blender" method="post">
      ${hidden('digest',take.digest)}${hidden('review',review.id)}
      <p>The move includes local positions, framing and a silent foot cue sheet. Private notes stay here.</p>
      ${guides?`<p>Choose <b>set guides</b> to include wall lines, climbs and lift positions on all floors. Blender shows editable wires with estimated 2.4 m walls. They stay out of renders. Only the camera comes back.</p>`:''}
      <div><button name="include" value="camera">Download camera only</button>
        ${guides?'<button name="include" value="camera-guides">Camera + set guides</button>':''}</div>
    </form>
    <form action="${base}/${take.id}/blender" method="post">
      ${hidden('digest',take.digest)}${hidden('review',review.id)}
      <p>Use Blender 5.3 with Gaussian splats for the model. Anyone with the file can extract ${take.report.visible.toLocaleString('en-US')} points. Colors and edges may differ. Check the opening and last frame in Rendered view.</p>
      ${pin?`<p>${e(pin.credit)} · ${e(pin.rights)}</p>
        <label class="gs-confirm"><input type="checkbox" name="permission" value="yes" required>I can include this model and its credit in an editable file.</label>`:''}
      <div><button name="include" value="model">Download camera and model</button>
        ${guides?'<button name="include" value="model-guides">Camera + model + set guides</button>':''}</div>
    </form>
    <p>Save your changes in Blender, then open <b>Return scan camera.py</b> in the Text Editor of your trusted export. Alt-P writes a camera JSON beside the scene. <a data-camera-reopen href="${base}/${take.id}/edit#bring-camera">Compare the move in a copy</a>.</p>`:`<p>Set GAMEBRAIN_BLENDER to the Blender executable on the Studio host, then restart Studio. The camera path is available separately above.</p>`}
  </details>`;
}

function controls({edit,base,take}){
  const ro=edit?'':'readonly';
  const num=(key,title,min,max,step='any')=>`<label>${title}<input type="number" min="${min}" max="${max}" data-key="${key}" step="${step}" required ${ro}></label>`;
  const pick=(key,title,values)=>`<label>${title}<select data-key="${key}" ${edit?'':'disabled'}>${options(values)}</select></label>`;
  return `<aside class="gs-control">
    <div class="gs-row"><strong data-mark>Camera</strong><span data-step></span></div>
    <canvas width="720" height="418" data-map role="img" aria-label="Floor plan from above. North is up. Numbered stops trace the route. Use position fields to move with the keyboard."></canvas>
    <p data-help>${edit?'Tap the map to place a stop. Drag the picture to aim.':'Select a numbered stop to check the picture.'}</p>
    ${edit?`<details data-storeys>
      <summary>Connect floors <span data-floor-count></span></summary>
      <p>Place a stop at the lift. Enter the next floor’s height above ground, or a negative height for a basement. Use 0 to return to ground.</p>
      <label>Destination · m<input data-destination type="number" min="-500" max="500" step="0.01" value="3"></label>
      <div class="gs-row gs-small">
        <button data-add-lift type="button">Add lift ride</button>
        <button data-remove-lift type="button" hidden>Remove ride</button>
      </div>
      <p data-lift-note role="status"></p>
      <p>A ride adds one stop and two seconds. Later stops move to the destination until the next lift. Draw walls on each floor separately. Stairs and slopes apply at ground level. Use a scan with both spaces.</p>
    </details>`:''}
    ${edit?'<button type="button" data-trace aria-haspopup="dialog" disabled>Trace walls from scan</button>':''}
    ${wallControls(edit)}
    ${climbControls(edit,take?.plan)}
    <div class="gs-row gs-steps" data-stops></div>
    ${edit?`<div class="gs-row gs-small"><button type="button" data-add>Add stop</button><button type="button" data-remove>Remove</button>
      <button type="button" data-undo disabled>Undo</button></div>`:`<a href="${base}/${take.id}/edit">Edit a copy</a>`}
    <div class="gs-grid">
      ${num('east','East · m',-20000,20000)}${num('north','North · m',-20000,20000)}
      ${num('height','Eye height · m',.5,10000)}${num('fov','Field of view · °',25,100,1)}
      ${num('heading','Heading · °',0,360,1)}${num('pitch','Tilt · °',-85,85,1)}
      ${num('seconds','To next · sec',1,10,1)}${pick('surface','Walking on',surfaces)}
    </div>
    <details data-align><summary>Orientation & scale</summary>
      <p data-size></p>
      <div class="gs-grid">
        ${pick('axis','Up direction',axes)}${num('unit','Metres per unit',.00001,10000)}
        ${num('lift','Lift scene · m',-10000,10000)}${num('alpha','Hide below · %',0,80,1)}
      </div>
      <p>Use 0.01 for centimetres. Compare a known distance, then check a door at eye level. The lowest 1% of visible points are ignored when estimating the floor. A positive lift moves the scene up.</p>
      ${edit?`<button type="button" data-fit>Fit a new path</button><p>Refit after rotating or rescaling. This replaces your stops. Undo keeps the previous path.</p>`:''}
    </details>
    <details data-motion><summary>Camera movement & light</summary>
      <div class="gs-grid">
        ${num('motion','Handheld · %',0,100)}${num('stride','Step length · m',.25,1.5)}
        ${num('exposure','Exposure · EV',-2,2)}
      </div>
      <p>Set handheld to zero for a dolly. A longer step slows the foot rhythm. Exposure changes brightness across the whole pass.</p>
    </details>
  </aside>`;
}

function review({base,project,take,notes,next,movie:viewMovie},e) {
  const path=base+'/'+take.id;
  const approved=notes[0]?.decision==='approve';
  return `<section class="gs-keep" data-verdict>
    <strong>v${take.version} · ${e(take.plan.name)}</strong>
    <p>${approved?'Picture approved for sound review':'Check the silent pass'} · ${notes.length?'Last decision on frame '+notes[0].frame:'No notes yet'}</p>
    <form method="post" action="${path}/review" data-note>
      <input type="hidden" name="digest" value="${take.digest}"><input type="hidden" name="id" value="${next}">
      <input type="hidden" name="previous" value="${notes[0]?.id??''}">
      <input type="hidden" name="frame">
      <label><span data-anchor>Frame note</span><input name="note" maxlength="320" required placeholder="What do you notice in this frame?"></label>
      <label class="gs-confirm"><input type="checkbox" name="checked" value="yes" data-checked>I watched the silent pass and checked scale, framing, gaps, people and privacy.</label>
      <div class="gs-row"><button type="submit" name="decision" value="approve" class="gs-primary" disabled>Approve picture</button>
      <button name="decision" type="submit" value="hold" disabled>Add note & hold</button></div>
    </form>
    ${notes.length?`<ol class="sp-notes">${notes.map(n=>`<li><button type="button" data-seek="${n.frame}">Frame ${n.frame}</button>
      <span>${n.decision==='approve'?'Approved':'Hold'} · ${e(n.note)}</span></li>`).join('')}</ol>`:''}
    <div class="gs-row">${viewMovie?'<a href="#film">Watch camera film</a>':''}
      <a href="${path}/edit">Edit a copy</a>
      <a href="/studio/projects/${project.id}/canvas?studioWork=splat.${take.id}">${take.plan.walls?.length||take.plan.climbs?.length||take.plan.stops.some(m=>m.level)?'Ask camera and gameplay':'Ask the camera team'}</a>
      <a href="${path}/path.json">Download camera path</a></div>
    <p>Private JSON includes positions, timing, credit and terms. The source file, path name and frame notes stay here.</p>
  </section>`;
}
function backdropDesk({notes,canStage,take,base,frame,source},e,hidden){
  const approval=notes[0];
  if(approval?.decision!=='approve')return '';
  return `<details class="sp-backdrop" data-backdrop>
    <summary>Bring this view to Film stage</summary>
    ${canStage?`<form method="post" action="${base}/${take.id}/backdrop" data-save-backdrop>
      ${hidden('digest',take.digest)}${hidden('review',approval.id)}${hidden('frame',frame)}
      <label><span>Use <strong data-backdrop-at>frame ${frame}</strong> as</span>
        <select name="projection"><option value="flat">A still · 1280 × 720</option><option value="sphere">A 360° panorama · 3072 × 1536</option></select>
      </label>
      <canvas aria-label="Background preview" role="img" data-view-draft hidden></canvas>
      <p data-backdrop-help>The picture stays fixed as the camera moves. Good for a locked shot.</p>
      ${source.pin?`<p>${e(source.pin.credit||'Check credit')} · ${e(source.pin.rights||'Check rights')}</p>`:''}
      <label class="gs-confirm"><input type="checkbox" name="confirm" required value="yes">
        I can use this background privately in this project.</label>
      <button class="gs-primary" disabled data-stage-view>Pin and open Film stage</button>
      <p role="status" data-backdrop-status>Saves one JPEG in your Library. Stage an actor in front of it. The scan and camera pass stay here.</p>
    </form>`:'<p>Enable the private Library and local film renderer on this Studio host to use a scan background.</p>'}
  </details>`;
}

function soundDesk({take,notes,base,project,canFilm,movie,source},e){
  const edited=base+'/'+take.id+'/edit';
  const latest=notes[0];
  const approved=latest?.decision==='approve';
  if(movie){
    const file='/studio/library/assets/'+movie.asset_id+'/versions/'+movie.id;
    const {room,feet,score}=movie.mix;
    const info=source.pin;
    return `<section class="gs-more" id="film" data-film-output>
      <h2>Camera film · v${take.version}</h2>
      <p>1280 × 720 · 24 fps · ${take.report.frames} frames · Private recording</p>
      ${movie.review!==latest?.id?'<p class="gs-alert">This recording belongs to an earlier picture decision. Review the current note before reusing it.</p>':''}
      <video controls playsinline preload="metadata" aria-label="Camera film" src="${file}/preview"></video>
      <div class="gs-row gs-steps">${take.report.stops.map((frame,i)=>
        `<button type="button" disabled data-film-frame="${frame}">Stop ${i+1} · ${frame}</button>`).join('')}</div>
      <p>Room · ${e(room)} · Footsteps ${feet}% · Music ${score}%</p>
      <p>${info?e(info.credit)+' · '+e(info.rights):'The Orrery · Original GameBrain practice scene'}. Check credit and permissions before sharing.</p>
      <p><a href="${file}/download">Download MP4</a> · <a href="/studio/library/assets/${movie.asset_id}#version-${movie.id}">${movie.pinned?'View in Library':'Pin again in Library'}</a>
        ${movie.pinned?` · <a href="/studio/projects/${project.id}/content/recordings?source=${movie.id}">Edit recording</a>`:''} · <a href="${edited}">Try another mix in a copy</a></p>
    </section>`;
  }
  if(!approved)return '';
  const music=take.key==='orrery'?50:0;
  const feet=take.report.contacts?64:0;
  const path=base+'/'+take.id;
  return `<section class="gs-more sp-mix" id="film" data-mix>
    <h2>Sound check</h2>
    <p>${take.report.contacts?`${take.report.contacts} steps follow the camera. Listen for the heel and the softer sole as the floor changes.`:'This path has no foot cues. Choose music or check the silent mix.'} Use headphones at a comfortable level.</p>
    <form method="post" action="${path}/render" ${canFilm?'data-print-film':''}>
      <input type="hidden" name="digest" value="${take.digest}"><input type="hidden" name="review" value="${latest.id}">
      <input type="hidden" name="audio">
      <div class="sp-levels">
        <label>Acoustic space<select name="room" data-lock><option value="gallery">Gallery</option><option value="courtyard">Courtyard</option><option value="dry">Dry</option></select></label>
        <label ${take.report.contacts?'':'hidden'}><span>Footsteps · <output data-feet>${feet}</output>%</span><input type="range" min="0" max="100" value="${feet}" name="feet" data-lock></label>
        <label><span>Music · <output data-score>${music}</output>%</span><input type="range" min="0" max="100" value="${music}" name="score" data-lock></label>
      </div>
      <div class="gs-row"><button type="button" data-audition data-lock>Listen with picture</button>
        <button type="button" data-stop disabled>Stop</button><a data-wav download="walk-mix.wav" hidden>Download WAV</a></div>
      <p data-listening role="status">An original score, synthesized footsteps and room reflections. Set both levels to zero to choose silence.</p>
      ${canFilm?`<label class="gs-confirm"><input type="checkbox" name="confirm" value="yes" data-lock required disabled>I checked this mix against the picture. I have permission to render and pin this private movie.</label>
        <button type="submit" class="gs-primary" disabled data-create>Render camera film</button>
        <div data-film-progress hidden><progress value="0" max="${take.report.frames}" aria-label="Frames rendered"></progress>
        <p role="status">Preparing the film on your host…</p></div>
        <p>One MP4 per camera pass. Save a copy to try a different version.</p>`:'<p>Enable Chromium and FFmpeg on the Studio host or start the media tour to save a film.</p>'}
    </form>
  </section>`;
}

export function splatContent(view,e) {
  const {base,take,edit,project,source:{key,stamp,pin},versions,next,frame}=view;
  const hidden=(k,v)=>`<input type="hidden" name="${k}" value="${e(v)}">`;
  return `<section class="gs-desk sp-desk" data-splats data-info="${e(JSON.stringify({base,key,stamp,edit,frame,match:view.match,renderer:edit?3:take.renderer,plan:take?.plan??view.photo?.recipe.plan??view.reconstruction?.view.plan}))}">
    <nav class="gs-row gs-crumb"><a href="/studio/projects/${project.id}">← ${e(project.title)}</a>
      ${versions.length?`<a href="#passes">Saved passes · ${versions.length}</a>`:`<a href="/studio/projects/${project.id}/scout">Location scout</a>`}</nav>
    <header class="gs-head"><h1>Splat camera</h1>${choose(view,e)}${photoForm(view,e)}</header>
    ${take?.renderer===1?`<p class="sp-note">${edit?'This copy previews the new surface detail. Save and review a new version to use it.':
      'This saved pass keeps its original rendering. Edit a copy to try improved walls, sky and other broad surfaces.'}</p>`:''}
    ${take?.renderer===2&&take.report.directional?`<p class="sp-note">${edit?
      'Complete color channels can change the picture with the viewing angle. Save and review this copy separately.':
      'This saved pass keeps its original colors. Edit a copy to use any complete directional color channels.'}</p>`:''}
    <div class="gs-work"><div class="gs-main">
      <section class="gs-view">
        <div class="gs-picture">
          <canvas data-view width="960" height="540" tabindex="0" aria-label="Gaussian capture. Drag or use the arrow keys to aim when editing."></canvas>
          <span class="gs-tag" data-mode>Preparing picture</span><span class="gs-clock" data-clock></span>
        </div>
        ${edit&&take?`<div class="sp-return" data-camera-head hidden>
      <strong data-camera-frame></strong>
      <div class="gs-row gs-small" data-compare-camera hidden>
        <button type="button" data-before-camera>Original</button>
        <button type="button" data-after-camera>Blender</button>
        <button type="button" data-first-change>First change</button>
      </div>
          <p data-frame-change></p>
        </div>`:''}
        <div class="gs-row gs-transport">
          <button class="gs-primary" data-play disabled>Preview silent pass</button>
          <button data-explore disabled aria-haspopup="dialog">Walk from here</button>
          <button data-back disabled>Start over</button>
          <button data-lite disabled aria-pressed="true">Draft</button>
        </div>
        <label class="gs-timeline"><span data-time>Frame 0</span><input type="range" data-frame min="0" max="1" value="0" aria-label="Camera frame" disabled></label>
        <p role="status" data-status>Loading the private capture…</p>
        ${edit?returnDesk(view):take.plan.track?'<p>Blender camera · One camera key per frame. Stop fields show rounded guides.</p>':''}
        ${!edit&&view.notes[0]?.decision==='approve'&&!view.movie?'<a href="#film" data-to-mix>Sound check ↓</a>':''}
      </section>
      ${edit?'':backdropDesk(view,e,hidden)}
      ${photoPanel(view,e)}
      ${view.reconstruction?`<p><a href="/studio/projects/${project.id}/places/${view.reconstruction.place}/reconstruct/${key}">Compare to source photos</a>
        · ${view.reconstruction.training?'Trained splat':'Sparse camera check'} · ${view.reconstruction.options.baseline===null?'Preview scale only. Verify distances before relying on metre values.':'Scale from one supplied camera distance.'}</p>`:''}
      <div class="gs-summary"><strong data-metrics></strong><p data-count></p><p data-caution class="gs-alert"></p></div>
      ${edit?`<form class="gs-save" data-save method="post" action="${base}">
        ${hidden('id',next)}${hidden('latest',versions[0]?.id??'')}${hidden('from',take?.id??'')}
        ${hidden('key',key)}${hidden('stamp',stamp)}${hidden('plan','')}
        <label>Pass name<input data-title maxlength="80" required disabled></label>
        ${pin?`<label class="gs-confirm"><input type="checkbox" name="permissions" value="yes" required>I can use this capture privately in this project.</label>`:''}
        <button data-submit disabled>Save silent pass</button>
        ${take?`<a href="${base}/${take.id}">Cancel</a>`:''}
        <p>Save to review a frame, ask the camera team or approve the picture for sound.</p>
      </form>`:review(view,e)}
    </div>
    ${controls(view)}
    </div>
    ${edit?floorSurvey():trailForm(view,e)}
    ${edit?'':roomOffer(view,e)}
    ${edit?'':blenderDesk(view,e,hidden)}
    ${edit?'':soundDesk(view,e)}
    <details class="gs-more"><summary>How the picture is made</summary>
      <p>${pin?`${e(pin.title)} · ${e(pin.credit||'No credit supplied')} · ${e(pin.rights||'Check rights before using this file')}`:'The Orrery is an original practice scene. Each brass step rises 20 cm. The star in the middle is 92 cm across.'}</p>
      <p>The camera draws soft, oriented ellipses from the capture’s color and opacity. Complete SPZ and PLY color sets of degree 1–3 respond to the viewing angle. A fixed sample of up to 120,000 points stands in for larger files. Draft uses a smaller picture with the same points. Large footprints are capped. Gaps or softness can change with resolution. Use the map as a guide and check clearance by eye.</p>
      <p>In the map, the origin is the middle of the capture after trimming the outer 1% on each side. Heading 0° looks north. During a walk, the amber line shows the camera path. Violet arrows mark climbs. Only the walls drawn in teal stop the player. A capture provides no collision mesh.</p>
    </details>
    ${versions.length?`<section id="passes" class="gs-more"><h2>Saved passes</h2>
      ${versions.map(v=>`<p><a href="${base}/${v.id}">v${v.version} · ${e(v.name)}</a> · ${e(v.created.slice(0,10))}</p>`).join('')}</section>`:''}
    ${walkControls(edit)}
    <script type="module" src="/splats/client.mjs"></script>
  </section>`;
}
