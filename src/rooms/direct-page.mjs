import {e,layout} from '../studio-pages.mjs';
import {StudioError} from '../studio-fields.mjs';
import {printRoute,soundName} from './location-film.mjs';
import {locationGame} from './location-game.mjs';

const uid='[a-f0-9-]{36}';
export const walkRoute=new RegExp(`^/studio/projects/(${uid})/places/floors/(${uid})/direct(?:/(${uid})(?:/(game|movie|progress|kit))?)?$`);
const row=(v,selected)=>`<option value="${v.id}"${selected===v.id?' selected':''}>Route ${v.version} · ${v.manual?'Recorded':v.down?'Down':'Up'} · Stairs ${v.flight+1}</option>`;

function movieCard(base,path,movie){
  const {pin,pinned,sound,report:{frames}}=movie;
  const media='/studio/library/assets/'+pin.asset_id+'/versions/'+pin.id;
  return `<div data-movie id="movie-${sound}" tabindex="-1">
    <div class="fl-row"><h3>${soundName(sound)}</h3><span>${frames} frames · ${(frames/24).toFixed(2)} s</span></div>
    <video src="${media}/preview" preload="metadata" controls playsinline aria-label="${soundName(sound)} version"></video>
    <div class="fl-row">
      <button type="button" data-view disabled>Match in 3D</button>
      ${pinned?`<a data-annotate="${base}/content/frame-notes/${pin.id}">Frame notes</a>`:''}
      <a href="${media}/download">Download MP4</a>
      ${pinned&&movie.review?`<a data-open-screen href="${base}/content/frame-notes/${pin.id}/screen">Review on Canvas</a>`:''}
    </div>
    <p data-where>Pause at the moment you want to inspect.</p>
    ${pinned?'':`<p>This movie is in the Library. Pin it to the project to use frame notes.</p>
      <form method="post" action="${path}/movie">
        <input type="hidden" name="sound" value="${sound}"><input type="hidden" name="confirm" value="yes">
        <input type="hidden" name="restore" value="${pin.id}">
        <button type="submit">Pin this version again</button>
      </form>`}
  </div>`;
}

function moviePanel(base,path,take,films,ready){
  if(!take)return '';
  const left=['silent','steps'].filter(sound=>!films.some(item=>item.sound===sound));
  return `<section class="lw-movie" data-walk-film>
    <h2>Film the route</h2>
    <p>1280 × 720 · 24 fps · ${take.frames.length} frames</p>
    ${films.map(m=>movieCard(base,path,m)).join('')}
    ${!left.length?'':!ready?'<p>Enable the local Library, Chromium and FFmpeg on the Studio host to render a movie.</p>':
      `<form method="post" action="${path}/movie" data-render>
        <label>Sound<select name="sound">
          ${left.map(value=>`<option value="${value}">${soundName(value)}</option>`).join('')}
        </select></label>
        <p>Footsteps follow the distance you travel. No microphone or reference photos.</p>
        <label class="lw-confirm"><input name="confirm" type="checkbox" value="yes" required>
          Render this saved route locally and pin the private MP4 to this project in the Library.</label>
        <button class="action">Render movie</button>
      </form>`}
  </section>`;
}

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

function kitPanel(base,take,exporter){
  if(!take||!exporter?.location)return '';
  return `<details class="lw-kit" data-set-kit>
    <summary>Open this set in another editor</summary>
    <p>Keep the camera keys, stair openings, individual objects and a separate collision model. All options include GLB models. The files have no audio or reference images.</p>
    <form method="post" action="${base}/${take.id}/kit">
      <div class="fl-fields">
        <label>Package<select name="editor">
          <option value="glb">GLB models and camera</option>
          <option value="godot">Playable Godot project</option>
          <option value="usd">OpenUSD stage for Unreal</option>
          ${exporter.canBlend?'<option value="blender">Editable Blender scene</option>':''}
        </select></label>
        <label>Detail<select name="quality"><option value="full">Full</option>
          <option value="fast">Lightweight</option><option value="blockout">Blockout</option></select></label>
      </div>
      ${exporter.canBlend?'':'<p>For a native .blend, configure Blender on the Studio host. You can also import the GLB in Blender.</p>'}
      <label class="lw-confirm"><input type="checkbox" required name="confirm" value="yes">
        Include all floors and this camera route. I can use the entire set, even parts outside the shot.</label>
      <button>Download set ZIP</button>
    </form>
  </details>`;
}

// Only a known, bounded look can be auditioned. A suggestion never writes
// controls, a new route or a URL. The creator must choose its button first.
function trial(reply){
  const prefix='Picture '+reply.picture+' · Try ';
  if(!reply.body.startsWith(prefix))return '';
  const line=reply.body.slice(prefix.length).split(' · ')[0];
  const options=reply.author==='Cinematographer'?{'65°':65,'81°':81,'96°':96}:
    reply.author==='Lighting Artist'?{Day:'afternoon',Sunset:'sunset',Dusk:'blue','Stair lights':'lantern'}:{};
  if(!Object.hasOwn(options,line))return '';
  return `<button type="button" data-trial="${options[line]}" data-at-picture="${reply.picture}">Try ${line} here</button>`;
}

function comparePanel(){
  return `<div class="lw-match" id="look-match" hidden>
    <div class="fl-row"><span id="look-left"></span><span id="look-right"></span></div>
    <input type="range" id="look-wipe" min="0" max="100" value="50" aria-label="Reveal saved look from the left">
    <div class="fl-row">
      <button id="look-before">Saved</button><button id="look-split">Split</button><button id="look-after">New</button>
      <button id="look-reset">Reset look</button>
    </div>
  </div>`;
}

function crewPanel(base,take,replies){
  if(!take)return '';
  return `<div class="lw-crew" id="location-team" hidden>
    <span data-pause-crew hidden>Pause to discuss this picture</span>
    <a data-picture-crew data-root="${base}/canvas?studioWork=route.${take.id}.">Ask the location team</a>
    <small>Draft only. Shares measurements, no image or model.</small>
    ${replies.length?`<details><summary>Team replies · ${replies.length}</summary>
      <p>Up to 12 recent replies for this route. Try a suggestion on its original picture.</p>
      ${replies.map(r=>`<section><div class="fl-row">
        <button type="button" data-picture="${r.picture}">Picture ${r.picture}</button>
        <strong>${e(r.author)}</strong><a href="${base}/missions/${e(r.mission)}">Mission</a></div>
        <p>${e(r.body)}</p>${trial(r)}</section>`).join('')}</details>`:''}
  </div>`;
}

function directorPage({base,path,place,list,take,replies,clean,games,ready,films,printing,exporter}){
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
            <canvas id="look-before-image" width="1" height="1" aria-hidden="true" hidden></canvas>
            <output data-at id="at">${label}</output>
            <button id="cut" class="action" hidden>Stop</button>
            <div data-pad id="pad" aria-hidden="true" hidden><div data-knob id="knob"></div></div>
          </div>
          <div class="fl-row lw-preview">
            <button id="watch" class="action" disabled>Play route</button>
            <input id="scrub" type="range" min="0" max="1" value="0" step="1" aria-label="Route frame">
            <output id="clock"></output>
          </div>
          <div class="fl-row lw-handoff" id="step-in">
            <button type="button" id="walk-now" disabled>Take control</button>
            <button type="button" id="walk-saved" hidden>Walk saved look</button>
          </div>
          ${take?comparePanel():''}
          <p role="status" id="cue"></p>
          ${crewPanel(base,take,replies)}
        </section>
        <aside>
          <div class="fl-fields">
            <label>Staircase<select id="flight">${options.join('')}</select></label>
            <label>Start<select id="down"><option value="up">Below</option><option value="down">Above</option></select></label>
            <label>Light<select id="light"><option value="afternoon">Day</option><option value="sunset">Sunset</option><option value="blue">Dusk</option><option value="lantern">Stair lights</option></select></label>
            <label>Field of view<select id="lens"><option value="65">65° · Close</option><option value="81" selected>81° · Walk</option><option value="96">96° · Wide</option></select></label>
          </div>
          <div class="fl-row"><button id="record" disabled>Record my walk</button>
            <button id="restore" hidden>Undo recording</button>
            <button id="auto" hidden>Use automatic move</button></div>
          <p id="instructions">Use the camera move above or record from this landing. Walk with the thumb pad or W A S D. Drag to look, or turn with Q and E. Up to 20 seconds. No microphone or screen recording.</p>
          <form method="post" action="${path}" id="keep"><input type="hidden" name="record"><input type="hidden" name="picture" disabled>
            <button class="action" disabled>Save route</button></form>
          <p id="version">${take?'Changes save as a new route.':'Keep the route to make a film or a game.'}</p>
        </aside>
      </div>
      <div id="from-version">${take?`<h2>Saved route ${take.version}</h2>
        <p id="earlier" hidden>The controls above have changed. Save or reopen this route before using the saved version.</p>`:''}
        <div id="deliver">
          ${kitPanel(path,take,exporter)}
          ${take?`<div class="lw-outputs">
            <div>
              ${moviePanel(base,path+'/'+take.id,take,films,printing)}
              <div id="printing" class="fl-row" hidden>
                <progress aria-label="Frames rendered"></progress>
                <button type="button" id="cancel-render">Stop render</button>
              </div>
              <p role="status" id="movie-status"></p>
            </div>
            ${gamePanel(base,path,take,games,ready,place)}
          </div>`:''}
        </div>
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
    const {record,picture}=await formData(request,110000,['record'],['picture']);
    check();
    if(picture!==undefined&&!/^[1-9]\d{0,2}$/.test(picture))throw new StudioError('Choose a picture from this new take.');
    const saved=book.save(p,id,record,Number(picture??0));
    return redirect(response,path+'/'+saved+(picture?'#picture-'+picture:''));
  }
  const printing=Boolean(tools.filmPrinter?.ready&&tools.libraryFiles);
  const links=rows=>rows.map(m=>({...m,review:!!tools.reviewMedia?.attachPin}));
  if(action==='movie'||action==='progress')return printRoute(p,id,key,action,path,{...tools,fragment(walk,movies){
    response.writeHead(200,{'Content-Type':'text/vnd.gamebrain.movie; charset=utf-8'});
    response.end(moviePanel(base,path+'/'+key,walk,links(movies),printing));
  }});
  if(request.method==='POST'&&action==='kit'){
    const fields=await formData(request,1024,['editor','quality','confirm']);
    check();
    if(!tools.layoutExporter?.location)throw new StudioError('Enable layout export on the Studio host.',409);
    return tools.layoutExporter.location({store,p,id,key,fields,response,check});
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
  const films=take?links(store.locationFilms.list(p,take)):[];
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'; style-src-attr 'none'");
  return page(response,directorPage({base,path,place,take,list,replies:take?book.replies(p,take):[],clean,games,films,printing,exporter:tools.layoutExporter,ready:Boolean(webBuilds)}));
}
