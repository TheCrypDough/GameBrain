import {variationDesk} from '../workspace/study-pair.mjs';
import {sets,defaults,rehearse,fps,frames,improvements} from './plan.mjs';
import {preview} from './preview.mjs';
import {outlinePanel} from './outline-panel.mjs';
import {studyReview} from '../workspace/study-client.mjs';
import {offerSettings} from '../workspace/guide-settings.mjs';
import {projectWriter} from '../exposure/writer.mjs';
import {board,prepare,png} from '../light-table/pictures.mjs';
import {pack} from '../light-table/file.mjs';
import {pose} from '../light-table/sequence.mjs';

function download(blob,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));

function start(root){
  const info=JSON.parse(root.dataset.setLab);
  const {key,saved}=info,def=sets[key];
  const get=name=>root.querySelector(`[data-rl="${name}"]`);
  const field=name=>root.querySelector(`[data-set-field="${name}"]`);
  const slider=name=>root.querySelector(`[data-set-fader="${name}"]`);
  const frame=get('frame'),seek=get('seek'),play=get('play'),shell=get('shell');
  const progress=get('progress'),message=get('bad'),keep=get('keep');
  const writer=keep?projectWriter(root):null;
  const snapshot=info.baseline?.settings??saved?.settings??defaults(key);
  const split=key==='lowmesh'?board(frame.width,frame.height):null;
  const jumps=[...root.querySelectorAll('[data-stl-jump]')];
  let trial,alternate,position=0,loop=null,view,photo=null;
  const review=studyReview(root,info,()=>trial,'set');
  const versions=variationDesk(root,def.fields,()=>trial,values=>{
    for(const f of def.fields)set(f.name,values[f.name]);
    refresh();
  },review,{
    source:frame.closest('.stl-glass'),
    check(values){
      const checked=rehearse(key,values);
      if(get('dark'))checked.unlit=rehearse(key,{...values,light:'off'});
      return checked;
    },
    last:()=>frames-1,
    label:(item,n)=>split?(item.settings.level==='hero'?'Near':'Far')+' · f'+n:seek?'f'+n:'Still',
    paint(target,item,n){
      view.paint(target,get('dark')?.checked?item.unlit:item,n,viewOptions());
      target.setAttribute('aria-label',def.title+' · '+item.caption);
    },
    redraw:()=>show(position)
  });
  function viewOptions(){
    return {far:get('far')?.checked,silhouette:get('ink')?.checked,guides:get('guides')?.checked,photo};
  }
  const values=()=>Object.fromEntries(def.fields.map(f=>[f.name,f.options?field(f.name).value:field(f.name).valueAsNumber]));
  function pause(){
    if(loop!==null)cancelAnimationFrame(loop);
    if(play)play.textContent='Play';
    loop=null;
  }
  function unavailable(text){
    pause();
    frame.hidden=true;
    message.textContent=text;
    message.hidden=false;
    for(const action of ['play','next','back','seek','png','take','keep','load'])if(get(action))get(action).disabled=true;
    for(const step of jumps)step.disabled=true;
  }
  function show(index){
    if(!trial||!view)return;
    position=clamp(index,0,frames-1);
    if(seek){
      seek.value=position;
      get('time').value='f'+position+' / '+(frames-1);
      get('back').disabled=position===0;
      get('next').disabled=position===frames-1;
      for(const step of jumps)step.setAttribute('aria-pressed',position===Number(step.dataset.stlJump));
    }
    try{
      const paired=versions.paint(position);
      if(split&&!paired){
        const ctx=frame.getContext('2d');
        const list=trial.settings.level==='hero'?[trial,alternate]:[alternate,trial];
        for(const [i,item] of list.entries()){
          view.paint(split,item,position,{far:get('far').checked,silhouette:get('ink').checked});
          ctx.drawImage(split,240,0,480,540,i*480,0,480,540);
        }
        ctx.fillStyle='#1c2929';ctx.fillRect(479,0,2,540);
      }else{
        view.paint(frame,get('dark')?.checked?alternate:trial,position,viewOptions());
      }
    }catch{unavailable('3D view interrupted. Keep the settings and reload to restore the preview.');}
  }
  function jump(index){pause();show(index);}
  const outlines=split?outlinePanel(get,()=>trial,jump):null;
  if(seek){
    seek.oninput=()=>jump(seek.valueAsNumber);
    get('back').onclick=()=>jump(position-1);
    get('next').onclick=()=>jump(position+1);
    for(const step of jumps)step.onclick=()=>jump(Number(step.dataset.stlJump));
    play.onclick=()=>{
      if(loop!==null)return pause();
      if(!trial||!view)return;
      if(position===frames-1)show(0);
      const start=performance.now(),from=position;
      play.textContent='Pause';
      function tick(now){
        const at=from+Math.floor(Math.max(0,now-start)*fps/1000);
        if(at>=frames)return jump(frames-1);
        if(at!==position)show(at);
        if(loop!==null)loop=requestAnimationFrame(tick);
      }
      loop=requestAnimationFrame(tick);
    };
  }
  for(const name of ['far','ink','dark','guides'])if(get(name))get(name).onchange=()=>jump(position);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',event=>{pause();if(!event.persisted)view?.dispose();});

  function refresh(){
    pause();
    get('replace').checked=false;
    get('ideas').replaceChildren();
    get('error').textContent=progress.textContent='';
    for(const id of ['caption','cue','scale'])get(id).textContent='';
    if(keep)get('kept').hidden=true;
    try{
      trial=rehearse(key,values());
      const s=trial.settings;
      if(split)alternate=rehearse(key,{...s,level:s.level==='hero'?'lod':'hero'});
      if(get('dark'))alternate=rehearse(key,{...s,light:'off'});
    }catch(error){
      trial=null;get('error').textContent=error.message;
    }
    versions.sync();
    outlines?.();
    review.review();
    get('glb').disabled=!trial;
    if(!trial)return unavailable('Adjust the controls to see the set.');
    get('caption').textContent=trial.caption;
    get('caption').toggleAttribute('data-warn',!!trial.warn);
    get('cue').textContent=trial.cue;
    get('scale').textContent=trial.scene.count+' triangles · '+(seek?'2 s at 24 fps':'Static frame')+' · 16:9';
    const options=improvements(trial);
    for(const option of options){
      const p=document.createElement('p'),b=document.createElement('button');
      b.textContent=option.label;
      b.type='button';
      b.onclick=()=>{
        for(const [k,v] of Object.entries(option.values))set(k,v);
        review.changed();refresh();
        field(Object.keys(option.values)[0]).focus({preventScroll:true});
      };
      p.append(b,' '+option.hint);
      get('ideas').append(p);
    }
    if(trial.warn&&!options.length)get('ideas').textContent=key==='lowmesh'?
      'The smallest available mesh still exceeds the target. Raise the limit or simplify the geometry in your editor.':
      'Move the wall closer or raise it before testing another lens.';
    if(!view)return unavailable('This device needs WebGL 2 for the preview. You can still download a GLB and review the settings.');
    frame.hidden=false;
    message.hidden=true;
    for(const action of ['play','seek','png','take','load'])if(get(action))get(action).disabled=false;
    for(const step of jumps)step.disabled=false;
    writer?.sync(trial.settings);
    show(position);
  }
  for(const f of def.fields){
    const node=field(f.name),fader=slider(f.name);
    node.oninput=()=>{
      if(fader&&node.validity.valid)fader.value=node.value;
      review.changed();refresh();
    };
    if(fader)fader.oninput=()=>{
      node.value=fader.value;
      review.changed();refresh();
    };
  }
  function set(name,value){
    field(name).value=value;
    if(slider(name))slider(name).value=value;
  }
  function reset(){
    for(const f of def.fields)set(f.name,snapshot[f.name]);
    for(const k of ['far','ink','dark','guides'])if(get(k))get(k).checked=k==='guides';
    position=0;
    review.reset();refresh();
  }
  get('reset').onclick=reset;

  if(key==='platefit'){
    const input=get('file'),source=get('source'),initial=source.textContent;
    get('load').onclick=()=>input.click();
    input.onchange=async()=>{
      const file=input.files?.[0];
      input.value='';
      if(!file||shell.disabled)return;
      shell.disabled=true;
      try{
        const candidate=await prepare(file);
        photo=candidate.canvas;
        source.textContent='Local photo · '+photo.width+' × '+photo.height+' preview';
        get('clear').disabled=false;
        show(0);
      }catch(error){source.textContent=error.message+(photo?' Kept the earlier photo.':'');}
      finally{shell.disabled=false;}
    };
    get('clear').onclick=()=>{
      photo=null;source.textContent=initial;
      get('clear').disabled=true;
      show(0);get('load').focus({preventScroll:true});
    };
    frame.onclick=event=>{
      if(shell.disabled||!trial)return;
      const rect=frame.getBoundingClientRect();
      const u=clamp(Math.round((event.clientX-rect.left)*100/rect.width),1,99);
      const v=clamp(Math.round((event.clientY-rect.top)*100/rect.height),1,99);
      try{rehearse(key,{...trial.settings,x:u,y:v});}
      catch(error){get('error').textContent=error.message;return;}
      set('x',u);set('y',v);review.changed();refresh();
    };
  }
  async function exportSet(button){
    if(!trial||shell.disabled||review.busy())return;
    pause();shell.disabled=true;
    progress.textContent='Preparing…';
    try{
      if(button==='glb'){
        const response=await fetch(root.dataset.back+'/set.glb',{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
          headers:{Accept:'model/gltf-binary'},body:new URLSearchParams({data:JSON.stringify(trial.settings)})});
        if(!response.ok||response.headers.get('content-type')!=='model/gltf-binary')throw new Error('Check the assignment and try the model export again.');
        download(await response.blob(),key+(split?'-'+trial.settings.level:'')+'.glb');
        progress.textContent='GLB ready for import.';
        return;
      }
      const canvas=board(960,540);
      if(button==='png'){
        view.paint(canvas,trial,position,{photo});
        download(await png(canvas),key+'-'+position+'.png');
        progress.textContent='PNG prepared.';
        return;
      }
      const rows=[],pictures=[];
      for(let i=0;i<frames;i++){
        progress.textContent='Rendering frame '+(i+1)+' of '+frames+'…';
        view.paint(canvas,trial,i);
        pictures.push({width:canvas.width,height:canvas.height,png:await png(canvas)});
        rows.push({...pose(i),hold:1});
      }
      const file=pack({plan:{screen:'wide',fps,fit:'contain',rows},pictures});
      if(button==='keep')return await writer.save(file,trial.settings,def.title);
      download(file,key+'.gbframes');
      progress.textContent='48 frames prepared for Light Table.';
    }catch(error){progress.textContent=error.message;}
    finally{
      shell.disabled=false;
      get(button==='keep'&&!get('kept').hidden?'open':button).focus({preventScroll:true});
    }
  }
  for(const k of ['glb','png','take','keep'])if(get(k))get(k).onclick=()=>exportSet(k);
  try{view=preview();}catch{}
  offerSettings(root,()=>trial?[[def.title,trial.caption]]:[]);
  reset();
  versions.resume();
  shell.disabled=false;
}

const root=document.querySelector('[data-set-lab]');
if(root)start(root);
