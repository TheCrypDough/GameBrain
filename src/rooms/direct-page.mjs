import {e,layout} from '../studio-pages.mjs';
import {StudioError} from '../studio-fields.mjs';
import {locationGame} from './location-game.mjs';

const uid='[a-f0-9-]{36}';
export const walkRoute=new RegExp(`^/studio/projects/(${uid})/places/floors/(${uid})/direct(?:/(${uid})(?:/(game))?)?$`);
const row=(v,selected)=>`<option value="${v.id}"${selected===v.id?' selected':''}>Route ${v.version} · ${v.manual?'Recorded':v.down?'Down':'Up'} · Stairs ${v.flight+1}</option>`;

function gamePanel(base,path,take,games,ready,place){
  if(!take)return '';
  return `<section class="lw-game" data-walk-game>
    <h2>Play the route</h2>
    ${games.map(g=>`<div class="fl-row"><strong>${e(g.label)}</strong>
      <a href="${base}/canvas?revision=${g.id}">Open on Canvas</a>
      <a href="${base}/revisions/${g.id}/play/export?format=html">Download game</a>
      <a href="${base}/finish?revision=${g.id}">Finish &amp; share</a></div>`).join('')}
    ${!take.marks?'<p>This shot stays near the start. Record a longer walk to make a game.</p>':
      !ready?'<p>Enable private web builds on the Studio host to make a game.</p>':
      `<p>Give players a reason to explore. They can watch this move or follow ${take.marks===1?'one mark':take.marks+' marks'} on foot to match the last camera angle.</p>
      <form method="post" action="${path}/${take.id}/game">
        <label>Title in the game<input required maxlength="64" name="title" value="Find the last view"></label>
        <label>Direction for players<input required maxlength="180" name="goal" value="Follow the marks. What do you see at the end?"></label>
        <label>Private revision name<input required maxlength="80" name="label" value="Location v${place.version} · Route ${take.version}"></label>
        <label class="lw-confirm"><input name="confirm" type="checkbox" value="yes" required>
          Include all the geometry, this route, the title and the direction in the playable file. I can use the set for this purpose.</label>
        <p>Check the whole set, including unseen floors. This saves a private browser game. If you share a download later, anyone with it can inspect the geometry.</p>
        <button class="action">Build game on Canvas</button>
      </form>`}
  </section>`;
}

function directorPage({base,path,place,list,take,clean,games,ready}){
  const levels=place.saved.levels;
  const options=levels.slice(1).map((_,i)=>`<option value="${i}">Floors ${i+1} and ${i+2}</option>`);
  const state=JSON.stringify({clean,fields:take?.fields??null});
  const label=take?'Route '+take.version:'New route';
  return layout('Direct a route',`<link rel="stylesheet" href="/rooms/location.css">
    <article data-location-editor data-route-editor data-path="${path}">
      <textarea hidden data-state>${e(state)}</textarea>
      <header class="fl-row"><a href="${base}/places/floors/${place.id}">← ${e(place.saved.name)} · Location v${place.version}</a>
        <a href="${base}">Project home</a></header>
      <div class="fl-row fl-title"><h1>Direct a route</h1>
        <label class="lw-pick">My routes<select data-versions>
          <option value="">New route</option>
          ${list.map(v=>row(v,take?.id)).join('')}
        </select></label>
      </div>
      <div class="fl-main">
        <section>
          <div class="fl-view">
            <canvas data-stage id="stage" tabindex="0" aria-label="3D set. Move with W A S D. Drag to look around. Q and E turn."></canvas>
            <output data-at id="at">${label}</output>
            <button id="cut" class="action" hidden>Stop</button>
            <div data-pad id="pad" aria-hidden="true" hidden><div data-knob id="knob"></div></div>
          </div>
          <div class="fl-row lw-preview">
            <button id="watch" class="action" disabled>Play route</button>
            <input id="scrub" type="range" min="0" max="1" value="0" step="1" aria-label="Route frame">
            <output id="clock"></output>
          </div>
          <p role="status" id="cue"></p>
        </section>
        <aside>
          <div class="fl-fields">
            <label>Staircase<select id="flight">${options.join('')}</select></label>
            <label>Start<select id="down"><option value="up">Below</option><option value="down">Above</option></select></label>
            <label>Light<select id="light"><option value="afternoon">Day</option><option value="sunset">Sunset</option><option value="blue">Dusk</option></select></label>
            <label>Field of view<select id="lens"><option value="65">65° · Close</option><option value="81" selected>81° · Walk</option><option value="96">96° · Wide</option></select></label>
          </div>
          <div class="fl-row"><button id="record" disabled>Record my walk</button>
            <button id="restore" hidden>Undo recording</button>
            <button id="auto" hidden>Use automatic move</button></div>
          <p id="instructions">Use the camera move above or record from this landing. Walk with the thumb pad or W A S D. Drag to look, or turn with Q and E. Up to 20 seconds. No microphone or screen recording.</p>
          <form method="post" action="${path}" id="keep"><input type="hidden" name="record">
            <button class="action" disabled>Save route</button></form>
          <p id="version">${take?'Changes save as a new route.':'Keep the route to make a game.'}</p>
        </aside>
      </div>
      <div id="from-version">${take?`<h2>Saved route ${take.version}</h2>
        <p id="earlier" hidden>The controls above have changed. Save or reopen this route before using the saved version.</p>`:''}
        <div id="deliver">${gamePanel(base,path,take,games,ready,place)}</div>
      </div>
      <script type="module" src="/rooms/direct-walk.mjs"></script>
    </article>`,'studio');
}

export async function directWalk([,p,id,key,action],tools){
  const {store,request,response,query,page,formData,check,redirect,webBuilds}=tools;
  const places=store.connectedPlaces,book=store.locationWalks;
  const base='/studio/projects/'+p,path=base+'/places/floors/'+id+'/direct';
  response.setHeader('Cache-Control','private, no-store');
  if(query.size)throw new StudioError('Open a route on a saved location.');
  if(request.method==='POST'&&!key){
    const {record}=await formData(request,110000,['record']);
    check();
    return redirect(response,path+'/'+book.save(p,id,record));
  }
  if(request.method==='POST'&&action==='game'){
    const fields=await formData(request,6144,['title','goal','label','confirm']);
    check();
    const game=await locationGame(p,id,key,fields,tools);
    return redirect(response,base+'/canvas?revision='+game);
  }
  if(request.method!=='GET'||action)throw new StudioError('Open a saved route.',405);
  const place=places.open(p,id);
  const take=key?book.open(p,id,key):null;
  const list=book.list(p,id);
  if(take&&!list.some(row=>row.id===key))list.push({id:key,version:take.version,flight:take.fields.flight,
    down:take.fields.down,manual:!!take.fields.input});
  const clean=take?.clean??book.geometry(p,id);
  const games=take?book.games(p,key):[];
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; connect-src 'self'; img-src 'self'; style-src-attr 'none'");
  return page(response,directorPage({base,path,place,take,list,clean,games,ready:Boolean(webBuilds)}));
}
