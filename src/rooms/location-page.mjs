import {StudioError} from '../studio-fields.mjs';
import {e,layout} from '../studio-pages.mjs';

const uid='[a-f0-9-]{36}';
export const locationRoute=new RegExp(`^/studio/projects/(${uid})/places/floors(?:/(options|plan|${uid})(?:/(${uid}))?)?$`);

function drawing(side,label){
  return `<section class="fl-drawing"><label><span data-${side}-label>${label}</span>
    <select data-${side} aria-label="${label} plan"></select></label>
    <canvas data-${side}-map width="800" height="630" aria-label="${label} plan. Tap to centre the stairs here, or use the coordinates below."></canvas>
    <div class="fl-row"><span data-${side}-point></span><a data-${side}-edit target="_blank" rel="noopener">Edit this plan ↗</a></div>
  </section>`;
}
function input(key,label,min,max,step){
  return `<label>${label}<input data-${key} type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}"></label>`;
}

function editor(){
  return `<nav class="fl-row fl-tools" aria-label="Edit location">
    <button data-plan aria-pressed="true">Plan</button><button data-walk aria-pressed="false">Walk in 3D</button>
    <select data-flight aria-label="Staircase"></select>
    <a hidden data-direct>Direct a route →</a>
    <button data-undo disabled>Undo</button><button data-redo disabled>Redo</button>
  </nav>
  <div class="fl-note" role="status" aria-live="polite"><strong data-status></strong> <span data-hint></span></div>
  <div class="fl-main">
    <div>
      <section data-drawing>
        <div class="fl-drawings">${drawing('from','Lower floor')}${drawing('to','Upper floor')}</div>
        <p class="fl-tip">Tap a plan to move its stairwell. The arrows show the climb. Studio lines up the two gold centres and cuts the opening for you.</p>
        <details><summary>Set exact centres in metres</summary>
          <div class="fl-fields">${['from','to'].map(side=>['east','north'].map(axis=>
            input(side+'-'+axis,(side==='from'?'Lower':'Upper')+' · '+axis,-500,500,.1)).join('')).join('')}</div>
          <button data-match>Use lower centre on both</button>
        </details>
      </section>
      <section hidden data-view aria-label="3D walk">
        <div class="fl-view">
          <canvas data-stage tabindex="0" aria-label="Walk with W A S D. Drag to look around. Q and E turn."></canvas>
          <output data-at></output>
          <div data-pad aria-hidden="true"><div data-knob></div></div>
        </div>
        <div class="fl-row">
          <button class="action" data-preview>Watch climb</button><button data-reverse>Start upstairs</button>
          <button data-restart>Reset</button>
          <label>Light<select data-time><option value="afternoon">Day</option><option value="sunset">Sunset</option><option value="blue">Dusk</option></select></label>
        </div>
        <p class="fl-tip">Drag to look. Use the thumb pad or W A S D to move. Q and E turn. Try coming back down.</p>
      </section>
    </div>
    <aside>
      <canvas data-section width="620" height="276" aria-label="Side view of the active flight"></canvas>
      <div class="fl-fields">
        ${input('rise','Floor spacing · m',2.4,6,.1)}
        ${input('run','Stair length · m',2.4,12,.1)}
        ${input('heading','Bearing · °',-360,360,5)}
        <button data-rotate>Turn 90°</button>
      </div>
      <div class="fl-row"><button data-find>Find a clear spot</button><button data-fit>Fit stairs</button></div>
      <div class="fl-row fl-levels"><button data-add>Add floor</button><button data-remove>Remove top floor</button></div>
      <label>Location name<input data-name maxlength="80" required></label>
      <div class="fl-row"><button class="action" data-save>Save location</button><button data-copy>Save as new</button></div>
      <small data-saved></small>
    </aside>
  </div>
  <p data-storage role="status"></p>
  <details><summary>How the floors fit</summary>
    <p>Choose saved layouts that each have a floor. A common stairwell needs a strip of clear space on each plan. Allow 1.62 m across and an extra 94 cm at each end. A second flight needs its own clear space on the middle floor. Turn or move the stairs to reach a different part of the room.</p>
    <p><b>Find a clear spot</b> keeps your dimensions and bearing. <b>Fit stairs</b> also tries a new direction and length. North stays up on both drawings. Floor spacing includes the walls and any ceiling on the lower plan.</p>
    <p>A saved location uses the exact versions you selected. To change one, choose <b>Edit this plan</b>. Save a new revision in Rooms, then refresh the list here and select it. A scan or reference photo stays in its own workspace. Check the walking route yourself. These dimensions are for a virtual set.</p>
  </details>`;
}

function locationPage(project,path,data,history){
  return layout('Connect floors',`<link rel="stylesheet" href="/rooms/location.css">
  <article data-location-editor data-path="${path}">
    <textarea hidden data-initial>${e(JSON.stringify(data))}</textarea>
    <header class="fl-row"><a href="${path.slice(0,-7)}">← Build a place · ${e(project.title)}</a>
      <a href="#saved-locations">Saved locations</a></header>
    <div class="fl-row fl-title"><h1>Connect floors</h1>
      <a href="${path.slice(0,-7)}/design/layout" target="_blank" rel="noopener">Draw a floor in Rooms ↗</a>
      <button data-refresh>Refresh plans</button></div>
    <p data-message role="alert"></p>
    <section data-empty hidden><h2>Draw your first floor</h2>
      <p>In Rooms, choose <b>Room</b> and tap opposite corners. Try a room 8 m wide and 10 m long. Choose <b>Save plan</b>. Return here and refresh. You can use the same plan on both floors, or draw a different one.</p>
    </section>
    <div data-editor hidden>${editor()}</div>
    <section id="saved-locations">
      <div class="fl-row"><h2>Saved locations</h2><a href="${path}">Begin a new location</a></div>
      <nav data-history aria-label="Saved locations">${history.map(row=>`<a href="${path}/${e(row.id)}"${data.current?.id===row.id?' aria-current="page"':''}>
        ${e(row.name)} · v${row.version} · ${row.floors} floors</a>`).join('')}</nav>
      <p>Up to 100 recent versions. Each link opens the original arrangement.</p>
    </section>
    <script type="module" src="/rooms/location-client.mjs"></script>
  </article>`,'studio');
}

export async function serveLocation([,p,action,plan],{store,request,response,page,query,formData,check}){
  const book=store.connectedPlaces,path='/studio/projects/'+p+'/places/floors';
  response.setHeader('Cache-Control','private, no-store');
  const json=(value,status=200)=>response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));
  if(request.method==='POST'&&!action&&!query.size){
    try{
      const fields=await formData(request,32768,['id','parent','record']);
      check();
      const current=book.save(p,fields);
      return json({current,history:book.history(p)});
    }catch(e){
      if(!(e instanceof StudioError))throw e;
      return json({error:e.message},e.status);
    }
  }
  if(request.method!=='GET'||plan&&action!=='plan'||query.size&&(action||query.size!==1||!query.get('plan')))
    throw new StudioError('Open the location from Build a place.');
  if(action==='plan'&&plan)return json(book.source(p,plan));
  if(action==='options')return json(book.options(p));
  const project=store.project(p),current=action?book.open(p,action):null;
  const first=query.get('plan');
  const options=book.options(p);
  const initial=current?.saved.levels??(first?[first]:[]);
  for(const id of new Set(initial)){
    if(!options.some(o=>o.id===id)){
      const {plan,...option}=book.source(p,id);
      if(!plan.floors.length)throw new StudioError('Draw a floor in Rooms first.');
      options.push(option);
    }
  }
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; connect-src 'self'; img-src 'self'; style-src-attr 'none'");
  return page(response,locationPage(project,path,{first,options,current},book.history(p)));
}
