
import { presets, newMove, places, actors, curves, shapes, rates } from './path.mjs';

const size=row=>row.frames+' frames · '+row.fps+' fps';
const option=(value,label)=>`<option value="${value}">${label}</option>`;
const select=(name,label,values)=>`<label>${label}<select data-field="${name}">${Object.entries(values).map(v=>option(...v)).join('')}</select></label>`;

export function shelfLinks(moves,projects,e){
  if(!projects.length) return '';
  return `<details class="cm-library"><summary>Camera moves · ${moves.length} reusable</summary>
    <p>Open a project to try a path. A copy leaves the original in place.</p>
    ${moves.length?'<ul>'+moves.map(row=>`<li>${e(row.label)} · ${size(row)}</li>`).join('')+'</ul>':''}
    <div class="row">${projects.map(p=>`<a class="quiet" href="/studio/projects/${e(p.id)}/content/moves#shelf">${e(p.title)}</a>`).join('')}</div></details>`;
}

function library({take,items,history,base,shelf,next},e) {
  const path=base+'/'+take?.id;
  return `<details class="cm-library" id="shelf"${take?.label?' open':''}>
    <summary>Move library · ${items.length} in this project · ${shelf.length} reusable</summary>
    <div class="cm-split"><section><h3>This project</h3>
      <div class="cm-stack">${items.map(row=>`<a href="${base}/${row.id}">${e(row.title)} <span>v${row.version}</span></a>`).join('')||'<p>Save a move to keep its timing here.</p>'}</div>
      ${take?`<h3>Versions of this move</h3><div class="row">${history.map(row=>`<a class="quiet" href="${base}/${row.id}"${row.id===take.id?' aria-current="page"':''}>v${row.version}</a>`).join('')}</div>
        <p>Share the path, lens, subject marks and timing with your other projects. Notes and appearance stay here.</p>
        ${take.label?`<form method="post" action="${path}/remove"><button class="quiet">Remove “${e(take.label)}” from reusable moves</button></form>`:
        `<form method="post" action="${path}/share"><label>Reusable move name<input name="label" value="${e(presets[take.spec.preset][0])}" required maxlength="72"></label>
        <button class="quiet">Make v${take.version} reusable</button></form>`}`:''}
      </section><section><h3>Reusable across projects</h3>
      ${shelf.map(row=>`<form class="cm-reuse" method="post" action="${base}/${row.move}/reuse">
        <input type="hidden" name="id" value="${next}"><div>${e(row.label)}<br><small>${size(row)}</small></div>
        <button class="quiet" aria-label="Use a copy of ${e(row.label)}">Use a copy</button></form>`).join('')||'<p>Open a saved version and give it a reusable name. It stays in your private Studio.</p>'}
    </section></div></details>`;
}

const viewButton=(name,label,active=false)=>`<button type="button" data-view="${name}" aria-pressed="${active}">${label}</button>`;

function files({take,outputs,base,tools},root,e) {
  const media=row=>`/studio/library/assets/${row.asset_id}/versions/${row.id}`;
  const video=outputs.find(row=>row.kind==='guide');
  const missing=tools.filter(kind=>!outputs.some(r=>r.kind===kind&&r.pinned));
  const title=missing.length===2?'Pin scene and guide':missing[0]==='guide'?'Pin silent guide':'Pin Blender scene';
  return `<section class="cm-output" id="outputs"><h2>Take v${take.version} with you</h2>
    <p>${size(take.spec)} · Saved version · Frame 0 in Studio is frame 1 in Blender.</p>
    <div class="row">
      ${missing.length?`<form method="post" data-export action="${base}/${take.id}/pin">
        <input type="hidden" name="stamp" value="${take.stamp}">
        <button class="action">${title}</button> <span role="status"></span></form>`:''}
      <a class="quiet" href="${base}/${take.id}/path.json" download>Download camera path</a>
      <a href="${root}/content/references?move=${take.id}">Shot references</a>
      ${video?.pinned?`<a href="${root}/content/recordings?source=${video.id}">Edit the guide</a>`:''}
      <a href="${root}/content/shots">Blender shots</a></div>
    ${missing.length?'<p>This creates local Library files and pins them to the project. It can take a minute.</p>':''}
    ${!tools.length?'<p>To build editable scenes and silent videos, enable Blender and FFmpeg on this Studio host.</p>':''}
    ${outputs.map(row=>`<p><a href="${media(row)}/download">Download ${row.kind==='scene'?'editable .blend':'silent MP4'}</a> ·
      <a href="/studio/library/assets/${row.asset_id}#version-${row.id}">${e(row.tool)} · ${row.pinned?'Pinned':'In Library'}</a></p>`).join('')}
    ${video?`<video controls playsinline preload="metadata" aria-label="Silent camera guide for version ${take.version}" src="${media(video)}/preview"></video>`:''}
  </section>`;
}

export function moveEditor(view,e){
  const {project,take,prior,history,base,next}=view;
  const latest=!take||history[0].id===take.id;
  const spec=take?.spec??newMove();
  const root='/studio/projects/'+project.id;
  return `<div class="cm" data-camera-editor data-at="${view.at}" data-prior="${e(JSON.stringify(prior?.spec??null))}">
    <div class="cm-title"><div><a class="back" href="${root}/content">← ${e(project.title)} · Content Studio</a>
      <h1>Camera moves</h1></div>
      <div class="row"><a href="#shelf">Move library</a>${take?`<a href="${base}">New move</a>`:''}<a href="${root}/canvas">Canvas ↗</a></div>
    </div>
    ${take&&!latest?`<p class="cm-status">Viewing v${take.version}. Save a separate copy or open <a href="${base}/${history[0].id}">the current version</a>.</p>`:''}
    <div class="cm-room">
      <section class="cm-stage" aria-label="Camera rehearsal">
        <div class="cm-strip">
          ${select('preset','Starting move',Object.fromEntries(Object.entries(presets).map(([k,[v]])=>[k,v])))}
          <div class="cm-tabs" role="group" aria-label="View">
          ${viewButton('lens','Lens',true)}${viewButton('over','Overhead')}${viewButton('compare','Compare')}</div>
        </div>
        <div class="cm-image"><canvas id="move-preview" width="800" height="450" aria-label="3D camera rehearsal"></canvas>
          <div class="cm-captions" hidden><span data-a>Saved</span><span data-b>Draft</span></div></div>
        <div class="cm-info"><p data-readout></p><output data-monitor></output></div>
        <div class="cm-time">
          <button type="button" data-play>Play</button>
          <button type="button" data-step="-1" aria-label="Previous frame">‹</button>
          <button type="button" data-step="1" aria-label="Next frame">›</button>
          <label>Frame<input data-frame type="number" min="0" value="0" step="1" inputmode="numeric"></label>
          <output data-count></output>
        </div>
        <input type="range" data-scrub min="0" max="${spec.frames-1}" value="0" aria-label="Playhead">
        <div class="cm-keys" aria-label="Position keys"></div>
        <div class="cm-buttons"><button type="button" data-insert>Add key</button>
          <button type="button" data-delete>Remove key</button>
          <button type="button" data-undo disabled>Undo</button><button type="button" data-redo disabled>Redo</button></div>
        <p data-tip>${e(presets[spec.preset][1])}</p>
        ${take?`<p><a data-camera-question href="${root}/canvas?cameraMove=${take.id}&amp;frame=${view.at}">Review frame ${view.at} with the crew</a></p>`:''}
      </section>
      <section class="cm-edit" aria-label="Move settings">
        ${select('shape','Frame shape',Object.fromEntries(Object.entries(shapes).map(([k,v])=>[k,v.join(':')])))}
        <div class="cm-fields">
          ${select('place','Backdrop',places)}${select('actor','Stand-in',actors)}</div>
        <div class="cm-fields"><label>Frames<input data-field="frames" type="number" min="24" max="720" step="1"></label>
          ${select('fps','Frames per second',Object.fromEntries(rates.map(n=>[n,n])))}</div>
        <label class="cm-check"><input type="checkbox" data-loop> Loop through the first key</label>
        <section class="cm-key"><h2 data-key-name>Camera position</h2>
          <div class="cm-fields"><label>Key frame<input type="number" data-key="frame" min="0" step="1"></label>
            <label>Lens · mm<input type="number" data-key="lens" min="12" max="100" step="any"></label></div>
          ${select('curve','Travel to next key',curves)}
          <details class="cm-geometry"><summary>Place camera and subject</summary>
            <p>Use metres. X goes right, Y away and Z up in the overhead view.</p>
            ${[['eye','Camera'],['aim','Look at'],['subject','Subject']].map(([field,label])=>`<fieldset><legend>${label}</legend>
              ${['X','Y','Z'].map((axis,i)=>`<label>${axis}<input type="number" data-vector="${field}" data-axis="${i}" step="any" min="-60" max="60" aria-label="${label} ${axis}"></label>`).join('')}</fieldset>`).join('')}
          </details>
        </section>
        <form method="post" id="cm-save" action="${base}">
          <input type="hidden" name="id" value="${next}">
          <input type="hidden" name="parent" value="${latest&&take?take.id:''}">
          <input type="hidden" name="spec" value="${e(JSON.stringify(spec))}">
          <label>Move name<input name="title" required maxlength="72" value="${e(take?.title??presets[spec.preset][0])}"></label>
          <details${take?.notes?' open':''}><summary>Direction notes</summary>
            <label>What needs to read on screen?<textarea name="notes" maxlength="480" rows="2">${e(take?.notes)}</textarea></label></details>
          <div class="cm-buttons"><button class="action" type="submit">${take?latest?'Save v'+(take.version+1):'Save a copy':'Save move'}</button>
            ${take&&latest?'<button type="submit" data-copy>Save a copy</button>':''}</div>
          <p role="status" class="cm-status" data-status>${take?'Saved · v'+take.version:'Local preview · No generation credits'}</p>
        </form>
      </section>
    </div>
    <noscript>Enable JavaScript to rehearse or change movement. Saved versions and downloads remain available.</noscript>
    ${take?files(view,root,e):''}
    ${library(view,e)}
    <script type="module" src="/moves/editor.js"></script>
  </div>`;
}
