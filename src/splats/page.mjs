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
    <p>Save your pass before changing the source. Use a Gaussian .splat or a binary little-endian Gaussian .ply with position, log scales, rotation, opacity and DC color. Up to 64 MiB and 1.5 million points.</p>
    ${canImport?`<details data-import><summary>Add my own capture</summary>
      <form action="${base}/import" method="post" enctype="multipart/form-data">
        <label>Capture file<input type="file" accept=".splat,.ply" name="file" required></label>
        <label>Title<input name="title" maxlength="96" required></label>
        <label>Credit<input name="credit" maxlength="200" required></label>
        <label>Rights and limits<input name="rights" maxlength="400" required></label>
        <label class="gs-confirm"><input type="checkbox" name="clear" value="yes" required>I have permission to store and study this capture privately, including recognizable people and places.</label>
        <p>The original bytes, including embedded comments, stay in the private Library under a neutral filename. Remove sensitive metadata before adding the file.</p>
        <button>Pin and open</button>
      </form></details>`:'<p>Enable Library storage on the Studio host to add a capture.</p>'}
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

function review({base,project,take,notes,next},e) {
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
    <div class="gs-row"><a href="${path}/edit">Edit a copy</a>
      <a href="/studio/projects/${project.id}/canvas?studioWork=splat.${take.id}">Ask the camera team</a>
      <a href="${path}/path.json">Download camera path</a></div>
    <p>Private JSON includes positions, timing, credit and terms. The source file, path name and frame notes stay here.</p>
  </section>`;
}
export function splatContent(view,e) {
  const {base,take,edit,project,source:{key,stamp,pin},versions,next,frame}=view;
  const hidden=(k,v)=>`<input type="hidden" name="${k}" value="${e(v)}">`;
  return `<section class="gs-desk sp-desk" data-splats data-info="${e(JSON.stringify({base,key,stamp,edit,frame,plan:take?.plan}))}">
    <nav class="gs-row gs-crumb"><a href="/studio/projects/${project.id}">← ${e(project.title)}</a>
      ${versions.length?`<a href="#passes">Saved passes · ${versions.length}</a>`:`<a href="/studio/projects/${project.id}/scout">Location scout</a>`}</nav>
    <header class="gs-head"><h1>Splat camera</h1>${choose(view,e)}</header>
    <div class="gs-work"><div class="gs-main">
      <section class="gs-view">
        <div class="gs-picture">
          <canvas data-view width="960" height="540" tabindex="0" aria-label="Gaussian capture. Drag or use the arrow keys to aim when editing."></canvas>
          <span class="gs-tag" data-mode>Preparing picture</span><span class="gs-clock" data-clock></span>
        </div>
        <div class="gs-row gs-transport">
          <button class="gs-primary" data-play disabled>Preview silent pass</button>
          <button data-back disabled>Start over</button>
          <button data-lite disabled aria-pressed="true">Draft</button>
        </div>
        <label class="gs-timeline"><span data-time>Frame 0</span><input type="range" data-frame min="0" max="1" value="0" aria-label="Camera frame"></label>
        <p role="status" data-status>Loading the private capture…</p>
      </section>
      <div class="gs-summary"><strong data-metrics></strong><p data-count></p><p data-caution class="gs-alert"></p></div>
      ${edit?`<form class="gs-save" data-save method="post" action="${base}">
        ${hidden('id',next)}${hidden('latest',versions[0]?.id??'')}${hidden('from',take?.id??'')}
        ${hidden('key',key)}${hidden('stamp',stamp)}${hidden('plan','')}
        <label>Pass name<input data-title maxlength="80" required></label>
        ${pin?`<label class="gs-confirm"><input type="checkbox" name="permissions" value="yes" required>I can use this capture privately in this project.</label>`:''}
        <button data-submit disabled>Save silent pass</button>
        ${take?`<a href="${base}/${take.id}">Cancel</a>`:''}
        <p>Save to review a frame, ask the camera team or approve the picture for sound.</p>
      </form>`:review(view,e)}
    </div>
    ${controls(view)}
    </div>
    <details class="gs-more"><summary>How the picture is made</summary>
      <p>${pin?`${e(pin.title)} · ${e(pin.credit||'No credit supplied')} · ${e(pin.rights||'Check rights before using this file')}`:'The Orrery is an original practice scene. Each brass step rises 20 cm. The star in the middle is 92 cm across.'}</p>
      <p>The camera draws soft, oriented ellipses from the capture’s color and opacity. A fixed sample of up to 120,000 points stands in for larger files. Draft uses a smaller picture with the same points. Large footprints are capped. Gaps or softness can change with resolution. Use the map as a guide and check clearance by eye.</p>
      <p>In the map, the origin is the middle of the capture after trimming the outer 1% on each side. Heading 0° looks north. A capture provides no collision mesh.</p>
    </details>
    ${versions.length?`<section id="passes" class="gs-more"><h2>Saved passes</h2>
      ${versions.map(v=>`<p><a href="${base}/${v.id}">v${v.version} · ${e(v.name)}</a> · ${e(v.created.slice(0,10))}</p>`).join('')}</section>`:''}
    <script type="module" src="/splats/client.mjs"></script>
  </section>`;
}
