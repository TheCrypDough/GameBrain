import {animationReview} from './request.mjs';
import {get,tell} from './view.mjs';
import {pack} from './file.mjs';
import {requestId} from '../studio-request.mjs';

async function request(url,options){
  const res=await fetch(url,{redirect:'error',...options});
  if(res.ok&&res.headers.get('content-type')?.startsWith('application/json'))return res.json();
  const body=await res.json().catch(()=>null);
  throw new Error(typeof body?.error==='string'?body.error:'Open the project again and check your Studio connection.');
}

function receipt(movie,prior,action){
  const valid=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(id);
  if(!valid(movie?.id)||!valid(movie.asset)||![0,1].includes(movie.pinned)||
    !(movie.cut===null||valid(movie.cut))||action==='cut'&&!movie.cut||
    prior&&(prior.id!==movie.id||prior.asset!==movie.asset||prior.cut&&prior.cut!==movie.cut)||
    !movie.pinned)throw new Error('The movie receipt is incomplete. Try again to verify this version.');
  return movie;
}

export function projectDesk(run,load,getState){
  const desk=get('project-desk'),{root,active,credit}=desk.dataset;
  const base=root+'/content/frames/animate',url=base+'/'+active;
  const controls=get('film-controls');
  const review=animationReview(root,url,getState,run);
  const pending=new WeakMap();
  let original=null,movie=controls&&JSON.parse(controls.dataset.initial);
  function update(){
    const state=getState();
    if(get('commit'))get('commit').disabled=!state.pictures.length;
    if(!controls)return;
    const ready=original===state,short=controls.dataset.short==='yes',enabled=controls.dataset.printer==='yes';
    review(ready);
    get('version').textContent=ready?'Saved version':'Earlier saved version';
    get('print').hidden=!ready||!!movie||!enabled;
    get('play-level').hidden=!ready;
    get('pin').hidden=!movie||movie.pinned;
    get('sound-edit-link').hidden=!ready||!movie?.pinned;
    get('cut').hidden=!movie?.pinned||short||!!movie.cut;
    get('edit').hidden=!movie?.cut;
    get('download-movie').hidden=get('film-view').hidden=!movie;
    get('film-hint').textContent=!ready?'Save a new version to print your changes.':
      !movie&&!enabled?'Enable local film printing on the Studio host.':
      short?'Extend a hold to reach a tenth of a second for editing.':
      movie?'Silent movie · add sound in your cut.':'Silent MP4 on your Studio host · dark background under transparent areas.';
    if(movie){
      const file='/studio/library/assets/'+movie.asset+'/versions/'+movie.id;
      if(movie.cut)get('edit').href=root+'/content/cuts/'+movie.cut;
      get('download-movie').href=file+'/download';
      if(original)get('sound-edit-link').href=root+'/content/sounds/edit?movie='+movie.id+'&fps='+original.plan.fps;
      if(get('watch').getAttribute('src')!==file+'/preview')get('watch').src=file+'/preview';
    }
  }
  if(get('keep'))get('keep').onsubmit=async e=>{
    e.preventDefault();
    const name=e.target.elements.title.value.trim();
    if(!name)return tell('Name this take first.',true);
    const next=await run(async()=>{
      const current=getState();
      const previous=pending.get(current);
      const id=previous?.name===name?previous.id:requestId();
      pending.set(current,{name,id});
      const info={id,parent:active||null,name,workflow:null,mission:null,...current.credit};
      tell('Saving the pictures and timing on your Studio host…');
      const result=await request(base+'/save',{method:'POST',headers:{
        accept:'application/json','content-type':'application/octet-stream',
        'x-gamebrain-take':encodeURIComponent(JSON.stringify(info))
      },body:pack(current)});
      if(result.id!==info.id)throw new Error('Verify the save before leaving.');
      current.dirty=false;
      return base+'/'+result.id+location.search;
    });
    if(next)location.assign(next);
  };
  if(controls){
    for(const key of ['print','pin','cut'])get(key).onclick=()=>run(async()=>{
      if(key==='print'&&getState()!==original)throw new Error('Save the edit as a version first.');
      tell(key==='print'?'Printing this saved version to MP4…':'Checking the exact movie…');
      const reply=await request(url+'/'+key,{method:'POST',headers:{accept:'application/json'},body:new URLSearchParams({id:active})});
      movie=receipt(reply,movie,key);
      update();
      tell(key==='cut'?'Your private rough cut is ready.':key==='pin'?'Movie pinned.':'MP4 saved and pinned to this project.');
    });
    run(async()=>{
      tell('Opening the saved pictures…');
      const response=await fetch(url+'/source',{redirect:'error'});
      if(!response.ok||response.headers.get('content-type')!=='application/octet-stream')
        throw new Error('Check the saved pictures on your Studio host. This version could not be opened.');
      await load(await response.blob(),JSON.parse(credit),true);
      original=getState();
      update();
      tell('Saved take opened · Changes stay on this device until you save a new version.');
    });
  }
  return update;
}
