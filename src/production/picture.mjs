import {portableDirection} from '../landscape/direction.mjs';
import {readSurface} from '../landscape/surfaces.mjs';
import {publicActing} from '../figure/stage-acting.mjs';
import {publicSite} from '../figure/stage-site.mjs';
import {publicShot,publicStyle} from '../figure/stage-style.mjs';
import {options as questControls,places} from '../quest/track.mjs';
import {StudioError} from '../studio-fields.mjs';

// Authenticated, picture-only material for a saved production comparison.
// No cut, audio files, crew notes or saved player progress cross this boundary.
export function pictureFor(store,row){
  const {kind,project,versionId,take}=row;
  if(kind==='rules'){
    const {game}=store.workflows.ruleGames.open(project,versionId);
    if(game.key==='runmap')return {kind,game:{...game,settings:{...game.settings,reward:'Pickup',keeps:'Unlock'}}};
    return {kind,game};
  }
  if(kind==='landscape'){
    const {data}=store.landscapes.open(project,versionId);
    const {kind:format,land,frame,shots=[]}=data;
    return {kind,data:{kind:format,land,frame,shots,surface:readSurface(data),...portableDirection(data.style)}};
  }
  if(kind==='drawing'){
    const {clip}=store.cels.open(project,versionId);
    return {kind,clip:{...clip,name:'',poses:clip.poses.map(p=>({...p,note:''}))}};
  }
  if(kind==='scene'){
    const scene=store.filmStage.open(project,take,versionId);
    const {title,balance,sound,cues,style,site,shots,...visual}=scene.plan;
    const plan={...visual,shots:shots.map(publicShot),...publicActing(scene.plan,scene.cast.length===2),
      ...(site&&{site:publicSite(site)}),...(style&&{style:publicStyle(style)})};
    const figures=scene.cast.map(({data})=>({...data,name:''}));
    return {kind,plan,figures,base:'/studio/projects/'+project};
  }
  if(kind!=='level')throw new StudioError('Choose a saved visual version.',404);
  const {data,genre}=store.levels.open(project,versionId);
  if(genre==='quest'){
    const fields=['points','roads',...Object.keys(questControls),...places];
    return {kind,genre,data:Object.fromEntries(fields.map(k=>[k,data[k]]))};
  }
  if(genre==='life')return {kind,genre,data:{...data,title:'Household',nameA:'A',nameB:'B'}};
  return {kind,genre,data:{...data,title:'Level'}};
}

export function pictureRoute(owner,plan,piece,{store,request,response,query}){
  if(request.method!=='GET'||query.size!==1||!query.has('work'))
    throw new StudioError('Choose a single version to view.');
  const saved=store.production.open(owner,plan);
  if(!saved.outputs.some(r=>r.id===piece))throw new StudioError('Choose a piece on this plan.',404);
  const source=store.production.work.source(owner,piece,query.get('work'));
  const data=pictureFor(store,source);
  response.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});
  response.end(JSON.stringify(data));
}

export function together(link,[before,now],e,view){
  const choice=view.trial?view.meeting.option:null;
  const first=choice?'Trial':'Before';
  const trial=choice&&{...now,title:'Edit trial',detail:'One change',
    href:now.href+'?trySetting='+[view.selected.id,before.id,now.id,choice.id].join('.')};
  const delta=choice&&{index:choice.index,key:choice.key,value:choice.was};
  const cue=choice?`<div class="pp-proof">
    <strong>${e(choice.label)}</strong>
    <span>Trial · ${e(choice.from)}</span><span>Now · ${e(choice.to)}</span>
    <small>Both start from ${e(now.title)}. Only the trial uses this setting from Before.</small>
  </div>`:'';
  const panel=(r,label)=>`<figure data-view-frame="${e(link+'/picture?work='+r.id)}">
    <figcaption><b>${label}</b><a href="${e(r.href)}" target="_blank" rel="noopener">${e(r.title)} ↗</a></figcaption>
    <div class="pp-monitor"><canvas role="img" aria-label="${label} · ${e(r.title)}"></canvas></div>
    <div class="pp-info"><span data-view-label>Opening ${e(r.kind)}…</span>
      <small>Plan v${r.planVersion} · ${e(r.detail)}</small></div>
  </figure>`;
  const landscape=before.kind==='landscape'||now.kind==='landscape';
  const rules=before.kind==='rules'||now.kind==='rules';
  const level=before.kind==='level'||now.kind==='level';
  const scene=before.kind==='scene'||now.kind==='scene';
  return `<section class="pp-visual" data-views aria-label="Picture comparison"${choice?` data-view-trial="${e(JSON.stringify(delta))}"`:''}>
    ${cue}
    <div class="pp-tools">
    <div class="pp-sides" role="group" aria-label="Pictures to show">
      <button data-side="0" type="button" aria-pressed="false">${first}</button>
      <button data-side="both" type="button" aria-pressed="true">Both</button>
      <button data-side="1" type="button" aria-pressed="false">Now</button>
      <button data-side="split" type="button" aria-pressed="false" hidden>Wipe</button>
    </div>
    <button type="button" data-view-expand hidden>Expand</button>
    </div>
    <div class="pp-screens">${panel(trial||before,first)}${panel(now,'Now')}</div>
    <label data-view-exercise hidden>Run the same exercise
      <select data-view-route></select>
    </label>
    <label data-view-mix hidden>Slide to compare
      <input type="range" min="0" max="100" step="1" value="50" data-view-wipe>
    </label>
    <div data-view-time hidden>
      <div class="pp-row">
        <button type="button" data-view-play>Play</button>
        <button type="button" data-view-step="-1" aria-label="Previous frame">−1</button>
        <button type="button" data-view-step="1" aria-label="Next frame">+1</button>
        <span data-view-clock></span>
      </div>
      <input type="range" min="0" step="1" value="0" data-view-scrub aria-label="Shared timeline">
      <label data-view-mode hidden><input type="checkbox" data-view-progress> Match progress instead of elapsed time</label>
    </div>
    <label data-view-pan hidden>Explore the platform level<input type="range" min="0" step="1" value="0" data-view-column></label>
    <small class="pp-view-hint">${rules?'Opening boards only. Open the game to play a turn. ':''}${choice&&level?'Local rehearsal. The original saves and play history stay unchanged.':level?'Level layouts only. Open the original to play with your cast. ':''}${scene?'Open the scene for sound and lip sync. ':''}${landscape?'Landscape shows the camera sequence or saved view. Open the original to play with your cast.':''}</small>
    <p role="status" data-view-status></p>
  </section>`;
}
