import { packs, ranges, times } from './plan.mjs';
import { playerPage } from './player-page.mjs';
import { moviePanel } from './movie-page.mjs';

const menu=(key,name,options,current)=>`<label>${name}<select name="${key}">${Object.entries(options).map(([k,title])=>
  `<option value="${k}"${k===current?' selected':''}>${title}</option>`).join('')}</select></label>`;
const slider=(f,key,title)=>`<label><span>${title}<output data-value="${key}">${f[key]} m</output></span>
  <input type="range" min="${ranges[key][0]}" max="${ranges[key][1]}" name="${key}" value="${f[key]}"></label>`;

function editor({base,settings:f,next,take,current},e) {
  return `<form class="ll-controls" method="post" action="${base}" data-layout-edit>
    <input type="hidden" name="id" value="${next}">
    <input type="hidden" name="parent" value="${current}">
    <input type="hidden" name="from" value="${take?.id??''}">
    <label>Name<input name="name" value="${e(f.name)}" maxlength="52" required></label>
    <div class="ll-cols">
      ${menu('pack','Building kit',packs,f.pack)}
      ${menu('time','Light',times,f.time)}
    </div>
    <div class="ll-street-label"><h2>Shape the street</h2>
      <button class="quiet" type="button" data-map-view>Drag on map</button></div>
    <p>Each bend shifts east or west. Move one and watch both sides rebuild.</p>
    <div class="ll-knots">
      ${slider(f,'first','1 · Gate bend') + slider(f,'middle','2 · Market bend') + slider(f,'last','3 · Harbor bend')}
    </div>
    <p role="status" data-moved></p>
    <details>
      <summary>Width, headland and seed</summary>
      ${slider(f,'width','Cartway width') + slider(f,'rise','Headland height')}
      <label>Building seed<input type="number" name="seed" min="1" max="99999" required step="1" value="${f.seed}"></label>
      <p>Set the rise to zero for flat ground. Changing the seed gives the shops new finishes and roof heights.</p>
    </details>
    <div class="row"><button class="action">Save street</button>
      <button type="button" class="quiet" data-restore>Reset changes</button></div>
    ${take?`<p>Editing v${take.version} as a new version. <a href="${base}/${take.id}">Keep the original</a></p>`:''}
    <details><summary>Bring in a saved layout</summary>
      <label>Layout JSON<input type="file" accept=".json,application/json" data-recipe></label>
      <p>Preview only the settings from your Street set file. This stays on your device until you save.</p>
      <p data-import-result role="status"></p>
    </details>
  </form>`;
}

function build(view) {
  const {canBuild,take:t,base,project}=view;
  if(project.media!=='game')return '';
  if(t.revision){
    const path='/studio/projects/'+project.id+'/revisions/'+t.revision;
    return `<div data-launched>
        <a class="action" href="${path}/play">Play this version</a>
        <p><a href="${path}/play/export?format=html">Download offline HTML</a></p>
        <p><a href="${path}/gameplay">Footage and trailers</a> ·
          <a href="/studio/projects/${project.id}/review-rounds?source=web-${t.revision}">Review the game</a></p>
      </div>`;
  }
  if(!canBuild||!t.checks.clear)return '<p>Enable web builds and pass the route checks to create a game.</p>';
  return `<form method="post" action="${base}/${t.id}/build" data-make-copy>
    <input type="hidden" name="digest" value="${t.digest}">
    <label class="ll-box"><input required type="checkbox" name="confirm" value="yes">Use this street name and layout in a private game with the four-shot film.</label>
    <button class="action">Build playable version</button>
    <p data-build-note role="status">Includes the offline HTML download. Publishing is separate.</p>
  </form>`;
}

function engineKit(view,e) {
  const {take:t,base,kit,canBlend,canExport}=view;
  if(!canExport)return '';
  const path=base+'/'+t.id;
  const file=kind=>kit.find(row=>row.role===kind);
  const save=(op,label,detail)=>`<form method="post" action="${path}/${op}" data-keep-kit>
    <input type="hidden" name="digest" value="${t.digest}">
    <label class="ll-box"><input type="checkbox" name="confirm" value="yes" required>${detail}</label>
    <button class="action">${label}</button>
    <p data-progress role="status"></p></form>`;
  const link=(v,title)=>`<a href="/studio/library/assets/${v.asset_id}/versions/${v.id}/download" download>${title}</a>`;
  return `<section class="ll-engine" id="engine">
    <h3>Take the street into an editor</h3>
    ${kit.length?`<p>Saved in Library · v${t.version} · ${e(file('model').sha256.slice(0,10))}</p>
      <a class="action" href="${path}/kit.zip" download>Download engine kit</a>
      <p>Unzip the folder. Open project.godot in Godot 4 and press Play. Try F to switch between the walk and film.</p>
      <p>${link(file('model'),'3D scene · GLB')} · ${link(file('texture'),'Trim sheet')} · ${link(file('music'),'Score')} · ${link(file('data'),'Layout and camera data')}</p>
      <details><summary>Surface and camera checks</summary>
        <p>Check the shutters, roof edges and paving on the first bend. Eight finishes share a 512 × 512 sheet at a target of 16 pixels per metre. Use horizontal repeat and vertex colors. In the GLB two materials handle painted surfaces and lamps.</p>
        <p>Camera_01 through Camera_04 cut at zero-based frames 0, 72, 156 and 228. Set 24 fps and a 16:9 frame. Ground and props are in metres. Sky, water, glows and stars depend on the player.</p>
        <p>Test the import and movement in each engine. Mesh edits alone leave the gameplay route unchanged.</p>
        ${kit.map(r=>`<p><a href="/studio/library/assets/${r.asset_id}#version-${r.id}">${e(r.filename)}</a> · ${r.pinned?'Pinned':'In Library'} · ${(r.size/1048576).toFixed(2)} MiB</p>`).join('')}
      </details>
      ${file('blender')?`<p>${link(file('blender'),'Download Blender scene')} · ${e(file('blender').tool)}</p>
        <p>The four cameras, lighting, packed texture and score are editable. Open the file in Blender and play frames 1–288.</p>`:
        canBlend?save('blender','Create Blender scene','Use the saved kit in Blender on this host and pin the scene in Library.'):
        '<p>Use the GLB in Blender or configure native Blender on the Studio host for a packed .blend file.</p>'}`:
    `<p>Keep the model with 14 editable shop groups and four cameras, materials, score and a playable Godot project.</p>
    ${t.checks.clear?save('kit','Save engine kit','Save and pin the street name, layout and generated assets to this project. The files stay in the private Library.'):'Pass the route checks first.'}`}
  </section>`;
}

function saved(view,e) {
  const {take:t,base,project}=view;
  const {checks:v,config:f,delta}=t;
  const path=base+'/'+t.id;
  return `<section class="ll-controls">
    <div class="ll-street-label"><h2>Version ${t.version}</h2>
      <a class="action" href="${path}/edit">Edit a copy</a></div>
    <p>${packs[f.pack]} · ${times[f.time]} · Seed ${f.seed}</p>
    <p>Width ${f.width} m · Rise ${f.rise} m · Bends ${f.first}, ${f.middle}, ${f.last} m</p>
    ${delta?`<div class="ll-delta"><b>${delta.moved.length} buildings moved since v${t.compared}</b>
      <p>${e(delta.moved.join(', '))} ${delta.locked?'· Beacon location held':''}</p>
      <label class="ll-box"><input type="checkbox" checked data-compare>Show v${t.compared} dashed in Map</label></div>`:''}
    <section data-survey>
      <h3>${v.clear?'Route clear':'Recheck this street'}</h3>
      <dl class="ll-check-list">
        <dt>Road sections checked</dt><dd>${v.steps}</dd>
        <dt>Building centers blocked</dt><dd>${v.solids} / 14</dd>
        <dt>Stars reached</dt><dd>${v.lit} / 3</dd>
        <dt>Walk to beacon</dt><dd>${v.arrived?'Finished':'Blocked'}</dd>
        <dt>Clear camera positions</dt><dd>${v.shots} / 288</dd>
      </dl>
      <p>These are automatic layout checks. Watch the cut yourself to check sight lines and try the movement before approving play.</p>
      <a href="/studio/projects/${project.id}/canvas?studioWork=street.${t.id}">Ask the street team</a>
      · <a href="#film">${view.movie?'View movie':'Movie file'}</a>
      ${view.canExport?' · <a href="#engine">Engine kit</a>':''}
    </section>
    ${build(view)}
    <p><a href="${path}/layout" download>Download layout JSON</a></p>
    <p>Includes the street name, local metres, road, buildings, stars, camera views and checks.</p>
    ${moviePanel(view,e)}
    ${engineKit(view,e)}
  </section>`;
}

export function streetContent(view,e) {
  const {base,settings,take,items,project,edit}=view;
  return `<section class="ll-editor" data-ll data-current="${e(JSON.stringify(settings))}" data-old="${e(JSON.stringify(take?.previous??null))}">
    <div class="ll-path"><a href="/studio/projects/${project.id}">← ${e(project.title)}</a>
      <span>Street set · Private</span></div>
    <h1>${e(settings.name)}</h1>
    <div class="ll-room">
      ${playerPage()}
      ${edit?editor(view,e):saved(view,e)}
    </div>
    <details class="ll-bottom">
      <summary>How the street works</summary>
      <p>Try a blockout first. The player, buildings and film share a 64 m route. The road bends every 16 m. Each frontage moves beyond the widest part of its bend. The final 24 m can rise to a headland.</p>
      <p>Houses use modular doors, shutters, windows and roof pieces. A single texture sheet supplies the surfaces. You can walk the public lane. The shops are exteriors. The scene is invented.</p>
      <p><a href="/studio/projects/${project.id}/content/environment">Work with weather and geographic terrain</a></p>
    </details>
    ${items.length?`<details class="ll-bottom"><summary>Recent streets · ${items.length}</summary>
      ${items.map(item=>`<p><a href="${base}/${item.id}">v${item.version} · ${e(item.name)}</a> · ${e(item.created.slice(0,16).replace('T',' '))} UTC</p>`).join('')}</details>`:''}
    <script type="module" src="/street/client.mjs"></script>
  </section>`;
}
