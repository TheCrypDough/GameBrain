import { samePicture } from '../survey/entry.mjs';
import { presets } from './worker.mjs';
import { newAngle } from './view-page.mjs';
import { distanceLink } from '../survey/span-page.mjs';
import { types } from '../places/location.mjs';

const link=v=>'/studio/library/assets/'+v.asset_id+'/versions/'+(v.version??v.id);
const grade=k=>k==='coverage'?'Camera check':presets[k].title+' splat';
const consent=`<label class="pl-check"><input type="checkbox" name="cleared" value="yes" required>
 I have permission to reconstruct this scene and use these photos for local training.</label>`;
function install({ready,storage}){
  if(!storage)return '<p>Enable private Library storage on this host to work with a photo set.</p>';
  return ready?'':`<section><h2>Set up this workstation</h2>
    <p>Collect photos now. To check cameras and train, run <code>npm run setup:reconstruction</code> in GameBrain and restart Studio.
    The optional local tools use 64-bit Python 3.12 on Windows or Linux. Camera checks use the CPU. Training needs a compatible GPU.</p></section>`;
}
function collect({storage,site,pictures},e){
  if(!storage)return '';
  const has=pictures.length>0;
  return `<details data-add-photos ${has?'':'open'}><summary>${has?'Add another group of photos':'Bring in photos'}</summary>
    <fieldset class="rc-setup" data-wait disabled>
    <div class="rc-duo">
      <div class="rc-tips">
        <h2>Plan a pass</h2>
        <div class="rc-toggle" role="group" aria-label="Capture plan">
          <button data-guide="outside" aria-pressed="true">Façade</button><button data-guide="inside" aria-pressed="false">Room</button>
          <button data-guide="detail" aria-pressed="false">Object</button>
        </div>
        <canvas width="660" height="320" data-shot-map aria-label="Overlapping camera positions from above"></canvas>
        <p data-tips></p>
        <p>Use one lens, crop and orientation. Move between shots. Keep most of the last view in the next. A turn from a single spot gives little depth.</p>
        <p><a class="sv-link" href="/ground-markers" target="_blank" rel="noopener">Print ground markers ↗</a> for easier floor and distance checks.</p>
        <details><summary>Practice with The Tide Room</summary>
          <p>Make 24 original views of the orrery in your browser. Add them privately to this set, then check the recovered path. Requires WebGL 2.</p>
          <label class="pl-check"><input type="checkbox" data-with-markers>Add four printed markers to the floor</label>
          <p>Try the marker reader without a printer. A to B measures 3.3 m. Check that C to D measures 3 m.</p>
          <button type="button" data-example>Make practice photos</button>
        </details>
      </div>
      <form data-upload method="post" enctype="multipart/form-data">
        <label>Photos<input name="photos" type="file" multiple required accept="image/png,image/jpeg,image/webp"></label>
        <p data-batch>Choose 6–48 overlapping stills, or add a smaller group. Files are sorted by name.</p>
        <div class="pl-fields">
          <label>Group name<input name="title" maxlength="84" value="${e(site.name.slice(0,84))}" required></label>
          <label>View<select name="role">${Object.entries(types).filter(([k])=>k!=='plan').map(([k,t])=>
            `<option value="${k}" ${k==='outside'?'selected':''}>${t}</option>`).join('')}</select></label>
        </div>
        <label>Credit<input name="credit" maxlength="200" required placeholder="Photographer"></label>
        <label>Usage terms<input name="rights" maxlength="400" required placeholder="Permission or license for this group"></label>
        <p>JPEG, PNG or WebP. Up to 16 MiB and 24 megapixels each, 320 MiB total. The original files stay in your private Library and may include GPS.</p>
        <label class="pl-check"><input type="checkbox" name="cleared" value="yes" required>I checked consent and terms. I can keep these images privately.</label>
        <button class="pl-go">Add photos</button>
      </form>
    </div>
    <div role="status" data-upload-state></div><button data-stop-upload hidden>Stop adding</button>
    </fieldset>
  </details>`;
}
function choose({pictures,base,path,ready,storage,previous},e){
  const selected=new Map(previous?.sources.map((s,i)=>[s.version,i]));
  const list=pictures.filter(v=>v.pinned&&v.role!=='plan');
  if(previous)list.sort((a,b)=>(selected.get(a.version)??99)-(selected.get(b.version)??99));
  if(!list.length)return '';
  return `<section id="choose-pass" data-choose>
    <fieldset class="rc-setup" data-wait disabled>
    <header class="rc-row"><h2>Choose a continuous pass</h2><strong data-counter></strong></header>
    <p>Keep photos in the order you moved. Move views with the arrows. Leave out floor plans and views of unrelated spaces. If you have enough overlap, uncheck one separate angle to test the model later.</p>
    <div class="rc-row"><button data-all>Select ${list.length>48?'first 48':'all'}</button><button data-none>Clear</button>
      <button data-thumbs aria-pressed="false">Show previews</button>
      <a href="${base}#pictures">Check image rights</a></div>
    <ol data-order>${list.map((v,i)=>`<li data-item data-version="${v.version}" data-revision="${v.revision}" data-bytes="${v.size}" data-view="${link(v)}/preview">
      <label class="pl-check"><input type="checkbox" ${(previous?selected.has(v.version):i<48)?'checked':''}><span data-number></span><span>${e(v.title)}<small>${types[v.role]} · ${e(v.credit||'Check credit')}</small></span></label>
      <button data-see aria-label="Preview ${e(v.title)}">View</button>
      <button data-earlier aria-label="Move ${e(v.title)} earlier">↑</button><button data-later aria-label="Move ${e(v.title)} later">↓</button>
    </li>`).join('')}</ol>
    <dialog data-dialog><form method="dialog"><button>Close</button></form><img alt=""><p></p></dialog>
    <form data-job method="post" action="${path}/check">
      <div class="pl-fields">
        <label>Horizontal view · °<input name="fov" type="number" min="25" max="100" step="any" value="${previous?.options.fov??''}" placeholder="Estimate lens"></label>
        <label>First to last camera · m<input name="baseline" type="number" min=".1" max="2000" step="any" value="${previous?.options.baseline??''}" placeholder="Use preview scale"></label>
      </div>
      <p>Both are optional. Measure the straight distance between the two camera positions. Leave it empty for a loop. Without a measurement, sizes are approximate.</p>
      ${consent}
      <button class="pl-go" data-start ${ready&&storage?'':'disabled'}>Check cameras</button>
      <p data-state role="status"></p><button type="button" data-stop hidden>Stop check</button>
    </form>
    </fieldset>
  </section>`;
}
function visitPhoto({record,base,path,matchedFloor,selected,canVisit},extra){
  if(!canVisit)return '';
  const model=path+'/'+record.capture;
  const next=matchedFloor?base+'/layout?on='+matchedFloor.id+'&amp;at=a.':model+'/floor?at=';
  const note=matchedFloor?'Revisit this camera in layout v'+matchedFloor.revision+'.':
    'Mark a floor first. You can start at this camera if there’s room.';
  return `<div data-rehearse hidden>
    <a class="sv-link" data-go-photo data-dest="${next}" ${matchedFloor?'data-fitted':''} data-ticket="${extra?'c'+selected.id:''}" hidden></a>
    <p>${note}</p>
  </div>`;
}

function details(view,e){
  const {record:r,pictures,path,source,ready,storage,project,base,history}=view;
  const {report,options,kind,sources,capture,parent,pin,training}=r;
  const byVersion=new Map(pictures.filter(p=>p.pinned).map(p=>[p.version,p]));
  const urls=sources.map(v=>byVersion.has(v.version)?link(byVersion.get(v.version))+'/preview':null);
  const matched=new Set(report.poses.map(p=>p.index));
  const omitted=sources.map((_,i)=>i).filter(i=>!matched.has(i));
  const splats='/studio/projects/'+project.id+'/splats';
  const exact=path+'/'+capture;
  const check=newAngle(view,e,urls,grade);
  const poses=report.poses.map(({index,q,forward})=>({index,q,forward,
    visit:samePicture(byVersion.get(sources[index].version),sources[index])}));
  const current={extra:check.extra,poses,marks:r.view.marks,
    scale:r.view.scale,urls,selected:r.view.selected,points:source?splats+'/points?source='+capture+'&stamp='+source.stamp:null};
  const nice=n=>n.toLocaleString('en-US');
  const siblings=history.filter(s=>s.parent===capture);
  return `<section data-report data-values="${e(JSON.stringify(current))}">
    ${check.heading}
    <header class="rc-row"><h2>${grade(kind)}</h2><strong>${matched.size} of ${options.count} views matched</strong></header>
    <div class="rc-review">
      <div>
        <canvas data-compare width="${report.width}" height="${report.height}" aria-label="${check.extra?'Compare an extra photo with the model':'Compare a source photograph with its recovered viewpoint'}"></canvas>
        <div class="rc-controls" ${check.extra?'hidden':''}><button data-prev aria-label="Previous camera">←</button>
          <label><span class="rc-label">Photo</span><select data-camera aria-label="View a matched camera">
            ${report.poses.map((v,i)=>`<option value="${i}">Photo ${v.index+1} · ${v.features} matches</option>`).join('')}</select></label>
          <button data-next aria-label="Next camera">→</button>
        </div>
        <label class="rc-wipe"><span>Photo</span><input data-wipe aria-label="Photo and model divider" type="range" min="0" max="100" value="50"><span>${training?'Splat':'Points'}</span></label>
        <p data-compare-state role="status"></p>
        ${visitPhoto(view,check.extra)}
        ${check.compare}
      </div>
      <div>
        ${check.details}
        <canvas data-map width="690" height="380" aria-label="Camera positions from above. The selected camera is gold."></canvas>
        <p data-view-label></p>
        <p><b>${nice(r.view.count)}</b> ${training?'Gaussians · '+nice(training.steps)+' training steps'+(training.degree?' · SH degree '+training.degree:''):'triangulated points · sparse preview'}<br>
          ${report.fov.toFixed(1)}° ${options.fov==null?'estimated':'supplied'} lens · ${report.error.toFixed(2)} px mean projection error<br>
          ${options.baseline===null?'Preview scale · no measured distance':options.baseline+' m supplied between end cameras'} · Estimated up</p>
        <p>${omitted.length?`<strong>Missing photos ${omitted.map(i=>i+1).join(', ')}.</strong> Add closer views between these positions and the nearest match.`:
          'All camera positions matched. Check windows, fine edges and details between the views.'}</p>
        <p>${r.view.plan?`The camera pass uses photos ${r.view.selected.map(i=>i+1).join(', ')}.`:
          'No continuous path. Add adjacent views to plan a camera pass.'} A good match cannot prove dimensions or clear a walkable floor.</p>
        ${source&&training?`<a class="sv-link" data-ground href="${exact}/floor">Mark a floor &amp; walk →</a>`:''}
        ${source&&r.view.plan?`<a class="rc-cta" href="${splats}?source=${capture}">Open in Splat camera →</a>`:''}
      </div>
    </div>
    ${!source?`<p><a href="/studio/library/assets/${pin.asset_id}#version-${capture}">Pin the model again</a> to compare views.</p>`:''}
    ${check.form}
    ${distanceLink(path,r,view.checks??[])}
    ${!training?`<div class="rc-more"><h3>Train a Gaussian splat</h3>
      <p>Use the matched cameras and photos on the Studio GPU. Draft is quickest. Fine detail spends more time resolving small features. View-dependent color trains for longer and uses more graphics memory to capture changes across angles. Reflections and unseen areas can still break up.</p>
      ${siblings.map(s=>`<a href="${path}/${s.capture}">Open saved ${grade(s.kind).toLowerCase()} →</a>`).join(' ')}
      ${!urls.every(Boolean)?'<p>Pin the original photos again to train.</p>':''}
      <form data-job data-train method="post" data-show-extra="${view.selected?.id??''}" action="${exact}/train">
        <input name="digest" type="hidden" value="${r.digest}">
        <label>Training<select name="kind">${Object.entries(presets).map(([key,v])=>`<option value="${key}">${v.title} · ${v.resolution} px · ${nice(v.steps)} steps</option>`).join('')}</select></label>
        ${consent}<button data-start class="pl-go" disabled ${source&&ready&&storage&&urls.every(Boolean)?'data-wait':''}>Train on this host</button>
        <p role="status" data-state></p><button type="button" data-stop hidden>Stop training</button>
      </form></div>`:`<p><a href="${path}/${parent}">Back to the camera check</a> to compare training settings.</p>`}
    <nav class="rc-more">
      ${source?`<a href="${link(pin)}/download">Download ${training?'splat':'points'} · PLY</a>`:''}
      <a href="${exact}/cameras.json">Camera data &amp; credits</a>
      <a href="${base}/layout">Plan walls &amp; doors</a><a href="${path}?resume=${capture}#choose-pass">Change photo selection</a>
    </nav>
    <details><summary>Sources and permissions</summary>
      <p>Private files. Confirm attribution, privacy, training, adaptation and distribution terms before release.</p>
      <ol>${sources.map((v,i)=>`<li>${e(v.title)} · ${e(v.credit||'No credit')} · ${e(v.rights||'Check terms')}
        ${matched.has(i)?'':' · Unmatched'}${urls[i]?` · <a href="${urls[i]}" target="_blank" rel="noreferrer">Photo</a>`:' · No longer pinned'}</li>`).join('')}</ol>
    </details>
  </section>`;
}
export function reconstructionContent(view,e){
  const {site,path,base,history,record,project}=view;
  return `<div class="pl-page rc" data-reconstruction data-path="${path}">
    <nav><a href="${base}">← ${e(site.name)}</a><a href="/studio/projects/${project.id}/places">All places</a></nav>
    <h1>Reconstruct from photos</h1>
    ${install(view)}
    ${record?details(view,e):collect(view,e)+choose(view,e)}
    ${history.length?`<section><h2>Saved passes</h2>
      ${history.map(item=>`<a class="pl-site" href="${path}/${item.capture}" ${item.capture===record?.capture?'aria-current="page"':''}>
        <strong>${grade(item.kind)} · ${item.matched}/${item.total} photos</strong>
        <span>${item.count.toLocaleString('en-US')} points · <time datetime="${item.created}">${item.created.slice(0,16).replace('T',' ')} UTC</time>${item.pinned?'':' · Unpinned'}</span></a>`).join('')}
    </section>`:''}
    <script type="module" src="/reconstruction/client.mjs"></script>
  </div>`;
}
