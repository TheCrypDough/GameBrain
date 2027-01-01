import {formats} from '../production/plan.mjs';
import {fitPanel} from './cast-fitting.mjs';
import {focusLabel} from './pose-focus.mjs';
import {posePanel} from './pose-panel.mjs';
import {auditionPage} from './audition.mjs';
import {directionPanel,studyPanel} from './performance-notes.mjs';
import {crewPanel} from './crew-page.mjs';
import {looks} from '../cast/look.mjs';
import {bodies,suits,weaves,draped,faces,moves,lights,labels} from './recipe.mjs';

const icon=path=>`<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"
  fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
function control(key,title,values,current,e){
  return `<label>${title}<select data-actor="${key}">${Object.entries(values).map(([id,item])=>
    `<option value="${id}"${current===id?' selected':''}>${e(Array.isArray(item)?item[0]:item)}</option>`).join('')}</select></label>`;
}
const range=(id,label,from,to,value,suffix='')=>`<label class="ac-range"><span>${label}
  <output data-read="${id}">${value}${suffix}</output></span><input type="range" min="${from}" max="${to}"
  value="${value}" data-actor="${id}" data-unit="${suffix}"></label>`;

function destinations({saved,crew,destinations:groups},p,e){
  if(!groups?.length)return '';
  const fresh=groups[0].rows[0].audition?'Return to your audition':'Choose a piece';
  function group({owner,version,plan,rows}){
    const url='/studio/projects/'+owner+'/production/'+plan;
    return `<section>
      <h3>${owner===p?'This project':'Linked production'} · Plan v${version}</h3>
      ${rows.map(row=>`<a href="${url}/${row.id}/cast?from=${p}&amp;take=${saved.id}"
        target="_blank" rel="noopener" data-ac-role="${row.id}">
        <span><strong dir="auto">${e(row.name)}</strong> <small>${e(formats[row.kind])}</small></span>
        <span>${row.audition?'Audition piece':row.local?'Use here':'Review copy'}&nbsp;↗</span>
      </a>`).join('')}
    </section>`;
  }
  return `<button type="button" data-ac-place aria-haspopup="dialog">Cast v${saved.version}</button>
    <dialog class="ac-places" data-ac-places aria-labelledby="ac-place-title">
      <div><h2 id="ac-place-title">${fresh}</h2><button type="button" data-ac-close>Close</button></div>
      <p>Saved performance · <strong dir="auto">${e(saved.name)}</strong> · v${saved.version}</p>
      <p data-ac-place-dirty hidden>Save first to include the changes in this draft.</p>
      ${crew?.guidance?.earlier?'<p>Earlier story guidance. Check the current version before casting.</p>':''}
      ${groups.map(group).join('')}
      <p>Each piece opens in a new tab. A different project needs its own copy. Recordings and private directions stay here.</p>
    </dialog>`;
}

export function actorContent({project,view},e){
  if(view.audition)return auditionPage(project,view.audition,e,view.guideOptions);
  const {initial:d,saved,crew,portrait,history,base:source,reference}=view;
  const base='/studio/projects/'+project.id,studio=base+'/actors';
  const offers=crew?.runs.flatMap(run=>run.people.flatMap(p=>p.settings))??[];
  const credits=saved?.credits??(crew?.focus?[]:source?.credits?.filter(c=>!c.control.startsWith('pose.'))??[]);
  const setup=JSON.stringify({data:d,credits,offers,fitLook:view.fitLook,focus:crew?.focus,design:portrait?.id??null,
    workflow:crew?.id??null,previous:saved?.id??null,canFit:!saved&&!!crew?.canFit,
    source:source?.id??null,reference:reference?.data??null});
  const select=(key,label,options)=>control(key,label,options,d[key],e);
  const historic=saved&&saved.latest!==saved.id;
  const nav=[['motion','Motion'],['poses','Poses'],['body','Actor'],['style','Style'],['wardrobe','Wardrobe'],['view','Camera'],['history','Takes']];
  return `<section class="ac" data-performance="${e(setup)}" data-studio="${studio}">
    <header class="ac-head">
      <div>
        <div class="ac-links"><a href="${base}/workspace">← Workspace</a>
          ${portrait?`<a href="${base}/characters/${e(portrait.card)}/studio?take=${portrait.id}">Source portrait · card v${portrait.version}</a>`:''}
          ${crew?`<a href="${base}/workspace/${crew.id}">${e(crew.title)}</a>`:`<a href="${base}/workspace?job=animate">Animation team</a>`}
        </div>
        <h1>Performance Studio</h1>
      </div>
      <div class="ac-save">
        <label class="ac-name"><span class="sr-only">Take name</span><input data-actor="name" maxlength="80" required value="${e(d.name)}" dir="auto"></label>
        ${saved?'':`<a href="${base}/film-stage">Start a scene →</a>`}
        <button class="ac-main" data-ac-save${historic?' hidden':''}>${saved?'Save v'+(saved.version+1):source?'Save new take':'Save take'}</button>
        ${saved?`<button data-ac-fork>Save as new</button>
        <div class="ac-shortcuts">
          ${destinations(view,project.id,e)}
          <a href="${studio}/${saved.id}/audition${crew?.auditionPiece?'?piece='+crew.auditionPiece:''}" data-ac-audition target="_blank" rel="noopener">Audition v${saved.version} ↗</a>
          <a href="${studio}/${saved.id}/film" data-ac-film title="Film this take">Film shot →</a>
          <a href="${studio}/${saved.id}/stage" data-ac-stage-link>Film stage →</a>
          <a href="${studio}/${saved.id}/game" data-ac-game title="Play this actor">Play →</a>
          <a href="${base}/landscape?actor=${saved.id}" data-ac-outdoors>Play outdoors →</a>
          <a href="${studio}/${saved.id}/sprites" data-ac-sprites title="Make sprites">Sprites →</a>
        </div>`:''}
      </div>
    </header>
    <div class="ac-status">
      <span data-ac-status role="status">${saved?'Private take · v'+saved.version+(historic?' · Older version':''):'Private draft · Local preview'}</span>
      ${historic?`<a href="${studio}/${saved.latest}">Open latest</a>`:''}
      ${saved?.copyOf?`<a href="${studio}/${saved.copyOf}">Copied from</a>`:''}
      ${saved?.previous?`<a href="${studio}/${saved.previous}">Previous version</a>`:''}
      ${source?`<a href="${studio}/${source.id}">Based on ${e(source.name)} · v${source.version}</a>`:''}
      <span data-ac-error role="alert"></span>
    </div>
    <div class="ac-desk">
      <section class="ac-preview" aria-label="3D preview">
        <div class="ac-window" data-ac-stage="${d.light}">
          <canvas data-ac-canvas aria-label="Full body character. Drag to orbit, or use the camera controls." tabindex="0"></canvas>
          <div class="ac-reference" data-ac-left hidden>
            <canvas data-ac-reference aria-label="Reference actor at the same point in the gesture"></canvas>
            <span data-ac-left-label>${reference?'v'+reference.version:'Opening'}</span>
          </div>
          <span class="ac-result" data-ac-right hidden>Current</span>
          <span class="ac-mark" data-ac-mark></span>
          <div class="ac-views">
            <button data-ac-home title="Front view">Front</button><button data-ac-side>Side</button>
            <button data-ac-focus aria-pressed="false">Close-up</button>
          </div>
          <p data-ac-fallback role="status">Preparing the stage…</p>
        </div>
        <div class="ac-transport">
          <button data-ac-play class="ac-main">Play</button>
          <button data-ac-sub aria-label="Previous frame">${icon('M6 6v12M18 5l-9 7 9 7z')}</button>
          <input aria-label="Frame" data-ac-time type="range" min="1" max="1" value="1">
          <button data-ac-add aria-label="Next frame">${icon('M18 6v12M6 5l9 7-9 7z')}</button>
          <output data-ac-code></output>
        </div>
        <div class="ac-under">
          <span data-ac-duration></span>
          <button data-ac-ink aria-pressed="false">Silhouette</button>
          <button data-ac-compare-take aria-pressed="false">Compare</button>
          <button data-ac-compare-pace aria-pressed="false">Two speeds</button>
          <button data-ac-still>PNG frame ↓</button>
          ${saved?`<a href="${studio}/${saved.id}/model" data-ac-model="${saved.version}" download>GLB · v${saved.version} ↓</a>`:''}
        </div>
        <div class="ac-pair" data-ac-pair hidden>
          <label><input type="checkbox" data-ac-sync checked> Same motion &amp; light</label>
          <label data-ac-elapsed-wrap hidden><input type="checkbox" data-ac-elapsed checked> Match seconds</label>
          <span>${reference?`<a href="${studio}/${reference.id}">${e(reference.name)} · v${reference.version}</a>`:'Opening look'} on the left. Orbit the right view to turn both.</span>
        </div>
        <div class="ac-speeds" data-ac-two hidden>
          <label>Left speed <input type="range" min="50" max="150" data-ac-pace>
            <output data-ac-pace-read></output></label>
          <div>
            <button data-ac-pace-85>85%</button><button data-ac-pace-100>100%</button><button data-ac-pace-115>115%</button>
            <button data-ac-use-pace class="ac-main"></button>
          </div>
          <p data-ac-pace-gap></p>
        </div>
        <div class="ac-speed-undo" data-ac-speed-change hidden>
          <span role="status" data-ac-speed-result></span>
          <button data-ac-speed-undo>Undo speed</button>
        </div>
        <p class="ac-hint" data-ac-export>${saved?'The GLB uses the saved actor and motion. Camera, guides and lighting are preview tools.':'Save a take to download an animated GLB for Blender and game engines.'}</p>
      </section>
      <section class="ac-inspector" aria-label="Direct the performance">
        ${!saved&&crew?.canFit&&history.rows.length?`<div class="ac-ref">
          <button data-ac-choose>Use a saved actor</button>
          <span>${source?'Keeps the original take.':'Try this team on an earlier take.'}</span>
        </div>`:''}
        ${!saved&&crew?.castTake?`<div class="pt-target">
          <strong>Audition · ${e(source.name)} · v${source.version}</strong>
          <p>Compare the team’s direction with the original. Save a separate take to keep your choices.</p>
        </div>`:''}
        ${crew?.focus?`<div class="pt-target">
          <strong>${crew.focus.face?'Expression crew':'Pose crew'} · ${e(focusLabel(crew.focus))}</strong>
          <p>${crew.poseTake?'Try settings on a separate take. Earlier credits stay on the source.':'This crew works on a standing study. Ask from a saved take to choose an exact frame.'}</p>
          <p>Group previews keep existing offsets and special transitions. Open Compare settings to change what stays.</p>
          ${crew.focus.face?'<p>Try the face first. Transition also affects body movement, so the group keeps yours. A new key can change the motion between poses. Check the frames on either side.</p>':''}
          <button type="button" data-pt-return>Show crew frame</button>
          <span data-pt-blocked role="status"></span>
        </div>`:''}
        ${crew?.guidance?`<div class="pt-target" data-ac-story>
          <strong>${crew.guidance.earlier?'Earlier guidance':'Author guidance'} · ${e(crew.guidance.topic)} · v${crew.guidance.version}</strong>
          <p dir="auto" class="ws-pre">${e(crew.guidance.text)}</p>
          <p>${crew.guidance.earlier?'The source changed. Check the current reference before reusing this interpretation.':'Does the gesture reveal what they know at this moment?'}</p>
          <a href="${base}/workspace/${crew.id}">Review the direction →</a>
        </div>`:''}
        ${crewPanel(crew,{credits},base,e)}
        <nav aria-label="Performance tools">${nav.map(([id,name],i)=>`<button data-ac-tab="${id}"
          aria-pressed="${!i}" aria-controls="ac-${id}">${name}</button>`).join('')}</nav>
        ${studyPanel()}
        ${directionPanel(crew,base,e)}
        <div id="ac-motion" data-ac-panel>
          <h2>Movement</h2>
          <div class="ac-moves">${Object.entries(moves).map(([id,[name]])=>
            `<button data-ac-move="${id}" aria-pressed="${id===d.motion}">${e(name)}</button>`).join('')}</div>
          <p class="ac-note" data-ac-tip>${e(moves[d.motion][2])}</p>
          ${select('face','Head movement',faces)}
          ${range('tempo','Speed',50,150,d.tempo,'%')}
          ${range('power','Intensity',50,125,d.power,'%')}
          <label class="ac-toggle" data-ac-travel><input type="checkbox" data-actor="travel"${d.travel?' checked':''}>Travel forward in the GLB</label>
          <p class="ac-hint" data-ac-distance></p>
          <p class="ac-hint">The camera follows the actor. Drag to orbit. Use the arrow keys on the stage to turn or tilt.</p>
        </div>
        ${posePanel(saved?.id)}
        <div id="ac-body" data-ac-panel hidden>
          <h2>Proportions &amp; face</h2>
          ${select('body','Silhouette',bodies)}
          <div class="ac-fields">${Object.entries(labels).map(([k,v])=>control('look.'+k,v,looks[k],d.look[k],e)).join('')}</div>
          <p class="ac-hint">The face is stylized in all four builds. Start with a saved portrait from <a href="${base}/characters">Live characters</a> to carry over its features.</p>
        </div>
        ${fitPanel(view.fitLook,base,e)}
        <dialog class="ac-room" data-ac-room aria-labelledby="ac-room-title" aria-describedby="ac-room-guide">
          <header>
            <div><h2 id="ac-room-title" data-ac-room-title></h2>
              <p id="ac-room-guide" data-ac-room-brief></p></div>
            <button type="button" data-ac-leave-room aria-label="Close fitting room" autofocus>×</button>
          </header>
          <div class="ac-turns">
            <div class="ac-links" role="group" aria-label="View all fittings">
              <button type="button" data-ac-turn="20">Front</button>
              <button type="button" data-ac-turn="90">Side</button>
              <button type="button" data-ac-turn="160">Back</button>
              <button type="button" data-ac-turn="0">Silhouette</button>
            </div>
            <span class="ac-hint" data-ac-room-note role="status"></span>
          </div>
          <div data-ac-rack></div>
          <div class="ac-turns">
            <strong data-ac-room-choice></strong>
            <button type="button" class="ac-main" data-ac-pick></button>
          </div>
        </dialog>
        <div id="ac-wardrobe" data-ac-panel hidden>
          <div class="ac-turns"><h2>Clothing</h2>
            <button type="button" data-ac-all-clothes aria-haspopup="dialog">See all outfits</button>
          </div>
          ${select('suit','Outfit',suits)}
          <div class="ac-colors">${[['fabric','Fabric'],['trim','Accent'],['pants','Trousers']].map(([id,label])=>
            `<label>${label}<input type="color" data-actor="${id}" value="${d[id]}"></label>`).join('')}</div>
          <div data-ac-weave${draped(d.suit)?'':' hidden'}>
            ${select('weave','Fabric weight',weaves)}
            ${range('breeze','Crosswind · left to right',-100,100,d.breeze,'%')}
            <button data-ac-calm>Still air</button>
            <p class="ac-hint">Turn the actor sideways. Step through a jump and watch the free edge catch up after landing. Wind follows the actor. The GLB keeps this motion.</p>
          </div>
          <p class="ac-hint" data-ac-static${draped(d.suit)?' hidden':''}>For moving fabric, try the Courier mantle, Wind scarf or Mariner coat.</p>
          <button data-ac-reset>Restore opening colors</button>
          <div class="ac-links"><button class="ac-main" data-ac-fit>Costume sheet · PNG ↓</button></div>
          <p class="ac-hint">Use this frame to check front, side, back, face, silhouette and color. The sheet includes no private title, notes or credits.</p>
          <p class="ac-hint">Rotate to inspect the back. Try Guard or Jump before deciding whether the silhouette works.</p>
          <div class="ac-links"><a href="${base}/workspace?job=wardrobe">Wardrobe team →</a>
            <a href="${base}/workspace?job=drape">Fabric in motion team →</a></div>
        </div>
        <div id="ac-view" data-ac-panel hidden>
          <h2>Framing &amp; light</h2>
          ${select('light','Light',lights)}
          ${range('yaw','Orbit',-180,180,24,'°')}
          ${range('pitch','Tilt',-18,34,6,'°')}
          ${range('zoom','Zoom',65,300,100,'%')}
          <label class="ac-toggle"><input type="checkbox" data-actor="guides" checked>Show turntable marks</label>
          <button data-ac-reset-view>Reset camera</button>
          <p class="ac-hint">PNG uses this framing and a transparent background. Light is saved for preview. Framing resets each time the take opens.</p>
        </div>
        <div id="ac-history" data-ac-panel hidden>
          <h2>Saved takes</h2>
          <a href="${studio}">Start a new actor</a>
          <ol data-ac-list>${history.rows.map(row=>`<li><a href="${studio}/${row.id}"${row.id===saved?.id?' aria-current="page"':''}>
            <span dir="auto">${e(row.name)}</span><small>v${row.version}</small></a>
            ${!saved&&crew?.canFit?`<a class="ac-ref-use" data-ac-use="${row.id}" href="${studio}?from=${crew.id}&amp;fit=${row.id}">Try this actor with the team →</a>`:''}</li>`).join('')}</ol>
          ${history.rows.length?'':'<p class="ac-hint">Save your first take to compare versions here.</p>'}
          ${history.before?`<button data-ac-more="${history.before}">Earlier takes</button>`:''}
        </div>
      </section>
    </div>
  </section><script type="module" src="/figure/client.mjs"></script>`;
}
