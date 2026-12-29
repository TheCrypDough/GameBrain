import {attachNotes} from '../workspace/drawing-notes-client.mjs';
import {filmPanel} from '../cels/movie.mjs';
import {uuid,imageRefs} from './model.mjs';
import {projectPlate} from './image.mjs';

async function request(url,init={}){
  const response=await fetch(url,{...init,headers:{accept:'application/json'},signal:AbortSignal.timeout(30000)});
  if(response.redirected||response.status===401)throw new Error('Sign in to Studio again.');
  const body=await response.json();
  if(!response.ok)throw new Error(body.error||'Check this shot.');
  return body;
}

export function files({root,get,info,edit,drawings,stop,seek,notice}){
  const base=root.dataset.root,url=base+'/multiplane',labels=info.labels;
  let selected=info.saved,shots=info.history,actions=info.drawings,pending,busy=false;
  const shot=()=>edit.state().shot;
  const movie=filmPanel({root,get,info,state:()=>({clip:shot()}),selection:()=>selected,dirty:edit.dirty,stop,desk:'multiplane'});
  const review=attachNotes({root,info,base,desk:url,take:()=>selected,stop,seek,
    playhead:()=>edit.state().frame,dirty:edit.dirty});
  async function submit(job){
    if(busy)return;
    stop();root.inert=busy=true;notice('Working…');
    try{
      const result=await job();
      notice(result||'');
    }catch(error){notice(error.message);}
    finally{root.inert=busy=false;}
  }
  async function image(id){
    const key='picture-'+id;
    if(!drawings[key])drawings[key]={image:await projectPlate(base,id)};
  }
  async function load(id){
    if(drawings[id])return;
    const data=await request(url+'/drawings/'+id);
    if(!data.clip||data.id!==id)throw new Error('Open that version of the drawing again.');
    drawings[id]=data.clip;
    labels[id]={id,name:data.name,version:data.version};
  }
  function list(){
    for(const row of shots.rows){
      const a=document.createElement('a');
      a.href=url+'/'+row.id+review.suffix;
      a.textContent=`Take ${row.version} · ${row.name} · ${row.frames} frames at ${row.fps} fps`;
      get('history').append(a);
    }
    get('earlier').hidden=!shots.before;
  }
  function options(){
    for(const row of actions.rows){
      const option=new Option(row.name+' · v'+row.version+' · '+row.frames+'f',row.id);
      get('available').append(option);
    }
    get('older').hidden=!actions.before;
  }
  function playLink(){
    const link=get('play-link');
    link.hidden=!selected||edit.dirty();
    if(!link.hidden)link.href=url+'/'+selected.id+'/play?frame='+edit.state().frame;
  }
  function update(){
    playLink();
    get('version').textContent=(selected?'Take '+selected.version:'New')+(edit.dirty()?' · Edited':'');
    get('save').disabled=!!selected&&!edit.dirty();
    get('save').textContent=selected?'Save new take':'Save shot';
    get('parent').hidden=!selected?.previous;
    if(selected?.previous)get('parent').href=url+'/'+selected.previous+review.suffix;
    for(const a of get('history').children){
      if(a.getAttribute('href')===url+'/'+selected?.id+review.suffix)a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    movie.update();
    review.update();
    const keep=edit.compact(drawings);
    for(const id of Object.keys(drawings))if(!keep.has(id))delete drawings[id];
  }
  get('save').onclick=()=>submit(async()=>{
    const value=shot(),previous=selected?.id??null;
    if(value!==pending?.shot||previous!==pending?.previous)pending={request:crypto.randomUUID(),shot:value,previous};
    const record=await request(url,{method:'POST',body:new URLSearchParams({data:JSON.stringify(pending)})});
    if(!uuid(record?.id)||record.id===previous||record.request!==pending.request||record.previous!==previous||
      record.name!==value.name||record.frames!==value.frames||record.fps!==value.fps||
      !Number.isSafeInteger(record.version)||record.version<=(selected?.version??0))
      throw new Error('Could not confirm this take. Save again to retry.');
    pending=null;selected=record;edit.saved(value);
    history.replaceState(null,'',url+'/'+record.id+review.suffix);
    get('history').replaceChildren();
    shots={rows:[record],before:record.version>1?record.version:null};
    list();update();
    return 'Saved take '+record.version+'. Export a frame or make a movie below.';
  });
  get('refresh').onclick=()=>submit(async()=>{
    const pins=await request(url+'/pictures');
    if(!Array.isArray(pins))throw new Error('Refresh pictures again.');
    const ids=new Set(pins.map(row=>row.id));
    const added=pins.find(row=>!info.plates.some(previous=>previous.id===row.id));
    // Keep the exact labels needed for Undo, even if a pin was removed
    // in another tab. Saving a take still requires all of its original pins.
    info.plates=pins.concat(info.plates.filter(row=>drawings['picture-'+row.id]&&!ids.has(row.id)));
    const select=get('add-from'),value=select.value;
    const group=get('pinned');
    group.replaceChildren(...pins.map(row=>new Option(row.title+' · '+row.label,'image:'+row.id)));
    group.hidden=!pins.length;
    if(added)select.value='image:'+added.id;
    else if(!value.startsWith('image:')||ids.has(value.slice(6)))select.value=value;
    if(imageRefs(shot()).some(id=>!ids.has(id)))return 'A picture was unpinned. Pin its original version again or replace that layer before saving.';
    if(added)return 'New picture selected. Add it as a layer or replace the selected art.';
    return pins.length?'Pictures are up to date.':'Pin a JPEG or PNG to this project in Library.';
  });
  get('earlier').onclick=()=>submit(async()=>{
    shots=await request(url+'/history/'+shots.before);list();
  });
  get('older').onclick=()=>submit(async()=>{
    actions=await request(base+'/cels/history/'+actions.before);options();
  });
  get('still').onclick=()=>{
    stop();
    const frame=edit.state().frame;
    get('image').toBlob(blob=>{
      if(!blob)return notice('Could not export this frame.');
      const a=document.createElement('a');
      a.download='shot-frame-'+frame+'.png';a.href=URL.createObjectURL(blob);a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    });
  };
  // Browsers can leave without blurring a field first. Protect the text the
  // creator is still typing even when the last complete shot is unchanged.
  let field;
  root.addEventListener('focusin',({target})=>{
    if(target.matches('input:not([type=range]):not([data-pl=frame])'))field={target,value:target.value};
  });
  root.addEventListener('focusout',()=>{field=null;});
  window.addEventListener('beforeunload',event=>{
    if(edit.dirty()||busy||field&&(field.target.value!==field.value||field.target.validity.badInput)){event.preventDefault();event.returnValue=true;}
  });
  list();options();
  if(actions.rows.length)get('add-from').value=actions.rows[0].id;
  return {selection:()=>selected,update,playLink,labels,load,image,submit,frameChange:review.frameChange,async init(){
    for(const id of imageRefs(shot()))await image(id);
    for(const id of Object.keys(info.labels))await load(id);
  }};
}
