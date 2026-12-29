import {compact,pose,timeline,at} from '../light-table/sequence.mjs';
import {pack} from '../light-table/file.mjs';
import {requestId} from '../studio-request.mjs';
import {picture} from './paper.mjs';

const max=12;
export function motionPlan(fps,parts,art){
  if(parts.length<1||parts.length>max||!parts.every(row=>Number.isInteger(row.view)&&art[row.view]))
    throw new Error('Choose a drawing for every step.');
  const plan={screen:'square',fit:'contain',fps,
    rows:parts.map(({view,hold})=>({...pose(view),hold}))};
  const take=compact(plan,art);
  return {...take,time:timeline(take.plan,take.pictures.length)};
}

export function motionDesk({desk,find,snapshot,download}){
  const dialog=find('motion'),canvas=find('preview'),ctx=canvas.getContext('2d');
  const list=find('parts'),clock=find('scrub'),rate=find('rate'),name=find('take-name');
  const play=find('play'),line=find('message'),links=find('paths');
  const base=desk.dataset.project,root=base+'/content/frames/animate';
  let draft=false;
  function unsaved(value){
    draft=value;
    find('pending').hidden=!value;
  }
  let clip,frame=0,running=false,request=null,writing=false;
  let drawings=[],labels=[],parts=[],memo=null,subject=null,lastName='';
  const holds=()=>Number(find('pace').value);
  const views=()=>drawings.map((v,i)=>v?i:-1).filter(i=>i>=0);
  function stop(){
    if(request!==null)cancelAnimationFrame(request);
    request=null;running=false;
    play.textContent='Play loop';
    play.setAttribute('aria-pressed','false');
  }
  function paint(index){
    frame=index;clock.value=String(index);
    const {time,pictures}=clip;
    const step=at(time,index),image=pictures[step.source];
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const position=time.exposures.indexOf(step);
    find('step').textContent=labels[parts[position].view]+' · '+(frame+1)+' / '+time.frames;
    for(const [i,node] of Array.from(list.children).entries())
      node.classList.toggle('ds-playing',i===position);
  }
  play.onclick=()=>{
    if(!clip||running)return stop();
    const start=performance.now(),offset=frame;
    running=true;play.textContent='Pause';play.setAttribute('aria-pressed','true');
    function tick(now){
      if(!running)return;
      const next=(offset+Math.floor(Math.max(0,now-start)*clip.time.fps/1000))%clip.time.frames;
      if(next!==frame)paint(next);
      request=requestAnimationFrame(tick);
    }
    request=requestAnimationFrame(tick);
  };
  clock.oninput=()=>{stop();if(clip)paint(Number(clock.value));};
  function receipt(){
    const id=memo?.saved;
    links.hidden=!id;
    if(!id)return;
    find('light').href=root+'/'+id;
    const rest=find('rest');
    if(rest.dataset.take!==id){
      rest.replaceChildren(...parts.map((step,i)=>new Option((i+1)+' · '+labels[step.view],i+1)));
      rest.dataset.take=id;
    }
    const move=find('action').value;
    find('rest-row').hidden=!move;
    find('game').href=base+'/levels?drawing=take.keep.'+id+(move?'&move='+move+'&rest='+rest.value:'');
  }
  find('rest').onchange=receipt;find('action').onchange=receipt;
  function update(index=0){
    stop();
    let problem='';
    try{
      clip=motionPlan(Number(rate.value),parts,drawings);
      const {time}=clip;
      clock.max=time.frames-1;
      find('length').textContent=(time.frames/time.fps).toFixed(2)+' s · '+time.fps+' fps';
      paint(time.exposures[index]?.start??0);
    }catch(err){
      problem=err.message;clip=null;find('length').textContent='';
      find('step').textContent='Check timing';
    }
    clock.disabled=play.disabled=find('download').disabled=!clip;
    find('add-step').disabled=parts.length===max;
    if(find('make'))find('make').disabled=!clip||!!memo?.saved;
    receipt();
    line.textContent=problem||(memo?.saved?'Take saved. Open it in either editor.':'');
  }
  function change(index=0){
    memo=null;unsaved(true);update(index);
  }
  function rebuild(focus){
    const options=views();
    list.replaceChildren(...parts.map(({view,hold},i)=>{
      const row=document.createElement('div');
      const jump=document.createElement('button'),thumb=document.createElement('canvas');
      jump.type='button';jump.setAttribute('aria-label','Preview step '+(i+1));
      thumb.width=thumb.height=72;
      const draw=src=>{
        const g=thumb.getContext('2d');g.clearRect(0,0,72,72);
        if(drawings[src])g.drawImage(drawings[src],0,0,72,72);
      };
      draw(view);jump.append(thumb);
      jump.onclick=()=>{stop();if(clip)paint(clip.time.exposures[i].start);};
      const choice=document.createElement('select');
      choice.setAttribute('aria-label','Drawing for step '+(i+1));
      if(!drawings[view])choice.add(new Option('Empty · '+labels[view],view));
      for(const id of options)choice.add(new Option(labels[id],id));
      choice.value=view;
      choice.onchange=()=>{const id=Number(choice.value);parts[i].view=id;draw(id);change(i);};
      const field=document.createElement('input');
      field.type='number';field.min=1;field.max=240;field.step=1;field.inputMode='numeric';field.value=Number.isFinite(hold)?String(hold):'';
      field.setAttribute('aria-label','Frames for step '+(i+1));
      field.oninput=()=>{parts[i].hold=field.valueAsNumber;change(i);};
      const remove=document.createElement('button');
      remove.type='button';remove.disabled=parts.length===1;
      remove.textContent='×';remove.setAttribute('aria-label','Remove step '+(i+1));
      remove.onclick=()=>{
        parts.splice(i,1);
        const j=Math.min(i,parts.length-1);
        rebuild(j);change(j);
      };
      row.append(jump,choice,field,remove);return row;
    }));
    if(Number.isInteger(focus))list.children[focus]?.querySelector('select')?.focus();
  }
  function reset(back,initial=false){
    const order=views();
    if(back&&order.length>2)order.push(...order.slice(1,-1).reverse());
    parts=order.map(view=>({view,hold:holds()}));
    rebuild();if(initial)update();else change();
  }
  find('add-step').onclick=()=>{
    if(parts.length>=max)return;
    const items=views(),view=items[(items.indexOf(parts.at(-1).view)+1)%items.length];
    parts.push({view,hold:holds()});
    rebuild(parts.length-1);change(parts.length-1);
  };
  find('forward').onclick=()=>reset(false);
  find('return-loop').onclick=()=>reset(true);
  find('pace').onchange=()=>{
    for(const row of parts)row.hold=holds();
    rebuild();change();
  };
  name.oninput=()=>change();
  rate.onchange=()=>change();
  dialog.oncancel=event=>{if(writing)event.preventDefault();};
  dialog.onclose=()=>{stop();};
  find('dismiss').onclick=()=>dialog.close();
  find('animate').onclick=()=>{
    const state=snapshot();
    const changed=state.art.some((v,i)=>v!==drawings[i]);
    const restart=!parts.length||!draft&&(subject!==state.subject||state.art.some((v,i)=>!!v!==!!drawings[i]));
    subject=state.subject;drawings=state.art;labels=subject[1];
    if(!views().length)return;
    if(changed||lastName!==state.name)memo=null;
    if(!draft&&(lastName!==state.name||!name.value))name.value=state.name||subject[0];
    lastName=state.name;
    find('return-loop').disabled=views().length<3;
    if(restart)reset(false,true);else{rebuild();update();}
    dialog.showModal();dialog.scrollTop=0;
  };
  async function perform(make){
    if(!clip||writing)return;
    stop();
    const title=name.value.trim();
    if(make&&!title){name.focus();line.textContent='Name the action before saving.';return;}
    writing=true;
    const controls=Array.from(dialog.querySelectorAll('button,input,select')).filter(c=>!c.disabled);
    controls.forEach(c=>c.disabled=true);
    line.textContent='Preparing the animation…';
    let problem='';
    try{
      const body=pack({plan:clip.plan,pictures:await Promise.all(clip.pictures.map(picture))});
      if(!make){download(body,'motion.gbframes');return;}
      memo??={id:requestId(),saved:null};
      const info={id:memo.id,name:title,parent:null,workflow:null,mission:null};
      const res=await fetch(root+'/save',{redirect:'error',method:'POST',body,headers:{
        accept:'application/json','content-type':'application/octet-stream',
        'x-gamebrain-take':encodeURIComponent(JSON.stringify(info))}});
      const data=await res.json().catch(()=>null);
      if(!res.ok||data?.id!==info.id)
        throw new Error(data?.error||'Could not confirm this take. Retry without changing the timing.');
      memo.saved=info.id;unsaved(false);
    }catch(error){problem=error.message||'Could not prepare this take.';}
    finally{
      writing=false;controls.forEach(c=>c.disabled=false);update();
      if(problem)line.textContent=problem;
      if(make&&memo?.saved)find('light').focus();
      else find(make?'make':'download').focus();
    }
  }
  find('download').onclick=()=>perform(false);
  if(find('make'))find('make').onclick=()=>perform(true);
  return {active:()=>dialog.open,dirty:()=>draft||writing};
}
