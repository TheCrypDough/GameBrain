import { limits, verdicts } from './plan.mjs';

function survey({key,photos,edit,base,project,take},e) {
  const number=(name,label,[min,max]=[],step='any')=>`<label>${label}<input type="number" data-num="${name}" step="${step}" ${min!==undefined?'min="'+min+'" max="'+max+'"':''} ${edit?'':'readonly'}></label>`;
  const select=(id,label,options)=>`<label>${label}<select data-${id} ${edit?'':'disabled'}>${options}</select></label>`;
  const input=(name,label,max=240)=>`<label>${label}<input data-note="${name}" maxlength="${max}" ${edit?'':'readonly'}></label>`;
  const photosMenu=photos.map(f=>`<option value="${f.id}">${e(f.title)} · ${e(f.label)}</option>`).join('');
  const comparison=Object.entries(verdicts).map(([k,label])=>`<option value="${k}">${label}</option>`).join('');
  return `<aside class="gs-control">
    <div class="gs-row"><strong data-active>Camera stop</strong><span data-step></span></div>
    <canvas width="780" height="454" data-map role="img" aria-label="North-up ground plan. Numbered stops trace the camera route. Use the position fields below for keyboard placement."></canvas>
    <p data-map-guide>${edit?'Tap to move this stop. Choose a number to change stops.':'Select any numbered camera stop.'}</p>
    <div class="gs-row gs-steps" data-marks aria-label="Choose stop"></div>
    ${edit?`<div class="gs-row gs-small"><button type="button" data-add>Add stop</button><button type="button" data-remove>Remove</button>
      <button type="button" data-undo>Undo move</button></div>`:''}
    <p class="gs-reading" data-floor></p>
    <div class="gs-grid">
      ${number('east','East · m') }${number('north','North · m') }
      ${number('height','Height above ground · m',limits.height)}
      ${number('heading','Heading · °',limits.heading,1)}
      ${number('pitch','Pitch · °',limits.pitch,1)}
      ${number('fov','Horizontal field · °',limits.fov,1)}
      ${number('seconds','To next stop · sec',limits.seconds,1)}
    </div>
    ${key!=='bell-hill'?`<details data-geo><summary>Coordinates & Street View</summary>
      <div class="gs-grid">${number('latitude','Latitude',[-90,90])}${number('longitude','Longitude',[-180,180])}</div>
      ${edit?'<button type="button" data-locate>Place coordinates</button>':''}
      <p>The footprint uses a spherical projection. Bearings are grid-relative. Google may choose a nearby ground panorama.</p>
      <p>Opening Street View sends this position, angle and field of view to Google in another tab. Only open a location you can share.</p>
      <button type="button" data-street>Open in Street View ↗</button>
      <a data-make-place target="_blank" rel="noreferrer">Find photos at this stop ↗</a>
      <p>Check the shot there. Keep Google imagery there too. No images or tile data come back into the project.</p>
    </details>`:'<p>Bell Hill is fictional. Choose a geographic asset for Street View.</p>'}
    <details data-compare><summary>Compare at this stop</summary>
      ${select('photo','Cleared reference','<option value="">No still</option>'+photosMenu)}
      <p>Use an authorized photo or generated concept. Pin a PNG or JPEG in the <a href="/studio/library?kind=image">project Library</a> before editing. Choose between the picture and the live view as you move.</p>
      ${select('verdict','After leaving and coming back',comparison)}
      ${input('note','What changed or stayed convincing?',220)}
      <p>Moving this stop or changing its view clears its comparison. The original stays on the saved version.</p>
    </details>
    ${!edit?`<a href="${base}/${take.id}/edit" class="action">Edit a copy</a>`:''}
  </aside>`;
}

function review(edit) {
  const row=(name,label,number=false)=>`<label>${label}<input data-review="${name}" ${number?'type="number" min="0" max="1000000" step="1"':'maxlength="240"'} ${edit?'':'readonly'}></label>`;
  return `<details class="gs-more" data-log><summary>Field notes & service budget</summary>
    <p>Keep this record with the exact route. For a live tiles test in another tool, enter the figures you observed. Studio makes no tile requests. This log cannot limit another app’s usage. Omit keys, private addresses and credentials.</p>
    <div class="gs-grid">${row('service','Engine build, plugin & service') }${row('credit','Attribution visible at delivery?')}
      ${row('detail','Detail setting & gap handling') }${row('loading','Load time, sky & visible holes')}
      ${row('allowance','Planned requests',true)}${row('requests','Observed requests',true)}</div>
    <p data-budget></p>
    ${row('returns','Which objects changed after a turn?') }${row('check','Collision, offline test & next step')}
  </details>`;
}

export function lens(edit=false) {
  return `<section class="gs-view">
  <div class="gs-picture">
    <canvas width="960" height="540" data-view tabindex="0" aria-label="3D scout. Drag to look. In Walk mode, use W A S D and arrow keys."></canvas>
    <span class="gs-tag" data-mode>Loading survey</span>
    <span class="gs-clock" data-clock></span>
  </div>
  <div class="gs-row gs-transport">
    <button type="button" class="gs-primary" data-play>Preview route</button>
    <button type="button" data-walk>Walk here</button>
    <button type="button" data-reset>Return to stop</button>
    <button type="button" data-enter hidden>Step into this frame</button>
    <button type="button" data-return hidden>Return to film</button>
    <button type="button" data-sound aria-pressed="false" hidden>Sound off</button>
  </div>
  <label class="gs-timeline"><span data-time>Frame 0</span><input type="range" data-frame min="0" max="1" value="0" aria-label="Route frame"></label>
  <div data-foot hidden>
    <div class="gs-row gs-drive">${[['left','Turn left'],['up','Forward'],['down','Back'],['right','Turn right']].map(([k,label])=>`<button type="button" data-drive="${k}">${label}</button>`).join('')}</div>
    <p>Hold the buttons or use WASD and the arrows. Drag the picture to look. Eaves block the walkway. Narrow hazards and doorways still need an engine test.</p>
  </div>
  <div class="gs-row" data-grip hidden><span data-pose></span>${edit?'<button type="button" data-use>Set stop here</button>':''}</div>
  <p role="status" data-status>Preparing the camera…</p>
  <figure data-still hidden><img alt="Comparison still from this project"><figcaption></figcaption></figure>
</section>`;
}

function exportsPanel({take,edit,base,project,movie,canFilm},e){
  if(edit)return '';
  if(take.report.blocked)return '<p>Clear the obstructed frames in a new version to export a film or walkable shot.</p>';
  const path=base+'/'+take.id;
  const permit=text=>`<input type="hidden" name="digest" value="${take.digest}">
    <label class="gs-confirm"><input type="checkbox" name="confirm" value="yes" required>${text}</label>`;
  const offline=`<section class="gs-more" id="inside">
    <h2>Step into the film</h2>
    <p>The offline player includes the route, complete local geometry, source credits and score. Pause at a frame, walk on open ground and return to the film. Coordinates from the map and comparison stills stay here. Geometry and credits can still identify a place.</p>
    <form method="post" action="${path}/inside.html">
      ${permit('I can keep a private copy including the models, credits and usage terms.')}
      <button>Download walkable shot</button>
    </form>
  </section>`;
  if(!movie)return offline+`<section class="gs-more" id="film"><h2>Keep the film</h2>
    ${canFilm?`<p>One continuous move, with music timed to each stop. Source notices stay in the survey. Check permissions before sharing a cut.</p>
      <form method="post" action="${path}/render" data-print-film>
        ${permit('I can render these models privately and pin a scored 720p MP4 to this project.')}
        <button>Render location film</button>
        <div data-film-progress hidden><progress value="0" max="${take.report.frames}" aria-label="Frames rendered"></progress>
        <p role="status">Opening the camera on the host…</p></div>
      </form>`:'<p>Configure Chromium and FFmpeg on your host or use the media tour for an MP4.</p>'}
    </section>`;
  const file='/studio/library/assets/'+movie.asset_id+'/versions/'+movie.id;
  let at=0;
  const stops=take.plan.stops.map((stop,i)=>{
    const frame=Math.min(at,movie.report.frames-1);
    at+=stop.seconds*24;
    return `<button type="button" disabled data-film-frame="${frame}">Stop ${i+1} · ${frame}</button>`;
  }).join('');
  return offline+`<section class="gs-more" id="film" data-film-output><h2>Location film · v${take.version}</h2>
    <p>24 fps · ${movie.report.frames} frames · 1280 × 720 · Private study</p>
    <video controls playsinline preload="metadata" aria-label="Saved location film" src="${file}/preview"></video>
    <div class="gs-row gs-steps">${stops}</div>
    <p><a href="${file}/download">Download MP4</a> · <a href="/studio/library/assets/${movie.asset_id}#version-${movie.id}">${movie.pinned?'View in Library':'Pin again in Library'}</a>
      ${movie.pinned?` · <a href="/studio/projects/${project.id}/content/recordings?source=${movie.id}">Edit recording</a>`:''}</p>
    <p>Credits stay here. Check the source requirements before sharing the film.</p>
    <ul>${movie.credits.map(c=>`<li>${e(c.credit)} · ${e(c.rights)}</li>`).join('')}</ul>
  </section>`;
}

export function scoutContent(view,e) {
  const {base,project,versions,key,stamp,places,take,edit,next,photos}=view;
  const name=places.find(item=>item.key===key).title;
  const front=take?base+'/'+take.id:base;
  const hidden=(k,v)=>`<input type="hidden" name="${k}" value="${e(v)}">`;
  return `<section class="gs-desk" data-scout data-info="${e(JSON.stringify({key,stamp,base,plan:take?.plan,photos,edit}))}">
    <nav class="gs-row gs-crumb"><a href="/studio/projects/${project.id}">← ${e(project.title)}</a>
      <a href="/studio/projects/${project.id}/places">Build a place</a>
      <a href="/studio/projects/${project.id}/content/city">City districts</a></nav>
    <header class="gs-head"><h1>Location scout</h1>
      <details><summary>${e(name)} · Change</summary>
        <form method="get" action="${base}"><label>Start a new route<select name="site">${places.map(site=>`<option value="${site.key}" ${site.key===key?'selected':''}>${e(site.title)}</option>`).join('')}</select></label>
        <p>Save your changes first. Opening a place starts a fresh route.</p>
        <button>Open place</button></form>
        <p><a href="/studio/projects/${project.id}/content/terrain">Build a geographic landscape</a> to scout your own location.</p>
      </details></header>
    <div class="gs-work">
      <div class="gs-main">
        ${lens(edit)}
        <div class="gs-summary"><strong data-metrics></strong><p data-result></p>
          <button type="button" data-issue hidden>Show first obstruction</button></div>
        ${edit?`<form class="gs-save" method="post" action="${base}" data-save>
            ${hidden('id',next)}${hidden('latest',versions[0]?.id??'')}${hidden('from',take?.id??'')}
            ${hidden('stamp',stamp)}${hidden('key',key)}${hidden('plan','')}${hidden('permissions','')}
            <label>Route name<input data-title maxlength="80" required></label>
            <label class="gs-permit" hidden><input type="checkbox" data-permit>I can use these stills privately in this project.</label>
            <button disabled data-submit>Save private route</button>
            ${take?`<a href="${front}">Cancel</a>`:''}
          </form>`:
          `<div class="gs-keep"><strong>v${take.version} · ${e(take.plan.name)}</strong>
            <div class="gs-row"><a class="action" href="/studio/projects/${project.id}/canvas?studioWork=scout.${take.id}">Ask the location team</a>
            <a href="${front}/path.json">Download camera path</a>
            ${take.report.blocked?'':`<a href="#inside">Walkable shot</a><a href="#film">${view.movie?'Watch movie':'Movie file'}</a>`}</div>
            <p>Private JSON includes source credits, exact positions at 24 fps and any survey coordinates. Photos, route name and notes stay in Studio.</p></div>`}
      </div>
      ${survey(view,e)}
    </div>
    ${exportsPanel(view,e)}
    ${review(edit)}
    <details class="gs-more"><summary>Sources, heights & accuracy</summary>
      <p data-model></p><ul data-credit></ul><p>Frames use the original terrain and roof triangles. This is a study of massing and movement with simplified materials. Check sight lines by eye. Walk mode follows the land and paving. Confirm water, bridges, slope safety and collision in the target engine.</p>
      <a rel="noreferrer" target="_blank" href="https://about.google/brand-resource-center/products-and-services/geo-guidelines/">Google’s imagery guidelines ↗</a>
    </details>
    ${versions.length?`<details class="gs-more"><summary>Saved routes · ${versions.length}</summary>
      ${versions.map(v=>`<p><a href="${base}/${v.id}">v${v.version} · ${e(v.name)}</a> · ${e(v.created.slice(0,10))}</p>`).join('')}</details>`:''}
    <script type="module" src="/scout/client.mjs"></script>
  </section>`;
}
