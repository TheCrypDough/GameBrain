import {loadDrawing,frameAt} from './player-drawing.mjs';
import {actionId,takeKey,takePart,cutouts} from './action-id.mjs';

const moves={idle:'Standing',run:'Running',jump:'Jumping',fall:'Falling'};
export function drawingDesk(root,{actor,rows,before,sets},changed,fail){
  const el=k=>root.querySelector('[data-lv-'+k+']');
  const path=root.dataset.project+'/cels',controls=el('casting');
  const preview=el('preview'),caption=el('action'),edit=el('edit-action'),more=el('older');
  const players=new Map(),setChoice=el('set-choice'),moreSets=el('more-sets');
  const choices=new Map(),items=new Map(),cache=new Map();
  const backgrounds=new Map(),holds=new Map(),table=root.dataset.project+'/content/frames/animate/';
  let selected=actor,cast=null,current='idle',loading=false,frame,start;
  function list(data){
    for(const item of data){
      if(items.has(item.id))continue;
      items.set(item.id,item);
      for(const select of choices.values())select.add(new Option(item.name+' · v'+item.version,item.id));
    }
    more.hidden=!before;
  }
  function stop(){
    cancelAnimationFrame(frame);frame=undefined;
    el('replay').textContent='Preview action';
  }
  function paint(index){
    const {canvas,edge}=cast.actions[cast.slots[current]];
    const g=preview.getContext('2d');
    g.clearRect(0,0,preview.width,preview.height);
    g.drawImage(canvas,0,index*edge,edge,edge,0,0,preview.width,preview.height);
  }
  function refresh(){
    stop();
    for(const [key,select] of choices){
      const photo=takePart(selected?.[key]);
      select.value=actionId(selected?.[key])??'';
      const mask=backgrounds.get(key);
      mask.parentElement.hidden=!photo;
      mask.disabled=!photo;
      mask.value=photo?.key??'keep';
      const frozen=holds.get(key);
      frozen.parentElement.hidden=!photo;
      if(photo){
        const count=items.get(actionId(selected[key]))?.poses??0;
        if(frozen.options.length!==count+1){
          frozen.replaceChildren(new Option('Play the whole take','0'));
          for(let i=1;i<=count;i++)frozen.add(new Option('Hold step '+i,i));
        }
        frozen.value=String(photo.pose);
      }
      select.disabled=key!=='idle'&&!selected;
    }
    const match=selected&&[...players.values()].find(row=>Object.keys(moves).every(key=>row.actor[key]===selected[key]));
    setChoice.value=match?.id??'';
    el('set-link').hidden=!match;
    if(match)el('set-link').href=root.dataset.project+'/levels?designer='+match.id;
    if(!selected?.[current])current='idle';
    const info=items.get(actionId(selected?.[current]));
    preview.hidden=el('replay').hidden=!cast;
    edit.hidden=!info;
    if(info){
      const photo=takePart(info.id);
      edit.href=photo?table+photo.id:path+'/'+info.id;
      const pose=takePart(selected[current])?.pose;
      caption.textContent=moves[current]+' · '+(pose?'Holding step '+pose:info.frames+' frames at '+info.fps+' fps');
      if(cast)paint(0);
    }else caption.textContent='Choose one action to play. Add other movements whenever you like.';
  }
  function play(time){
    if(!cast||el('player').hidden||document.hidden){stop();return;}
    start??=time;
    const action=cast.actions[cast.slots[current]];
    const tick=(time-start)*.06;
    paint(frameAt(action,tick,false));
    if(tick*action.fps>=60*action.holds.reduce((a,b)=>a+b,0)){stop();return;}
    frame=requestAnimationFrame(play);
  }
  el('replay').onclick=()=>{
    if(frame!==undefined){stop();return;}
    start=undefined;el('replay').textContent='Stop preview';
    frame=requestAnimationFrame(play);
  };
  window.addEventListener('pagehide',stop);
  async function request(url){
    const res=await fetch(url,{redirect:'error',headers:{accept:'application/json'}});
    const result=await res.json();
    if(!res.ok)throw new Error(result.error||'Reopen this project.');
    return result;
  }
  async function choose(next,focus='idle'){
    if(loading)return false;
    const active=document.activeElement;
    loading=true;root.inert=true;stop();
    caption.textContent='Fitting drawings to the player…';
    try{
      let drawings=null;
      if(next){
        const ids=[...new Set(Object.values(next).filter(Boolean))],actions=[];
        for(const id of ids){
          if(!cache.has(id)){
            const photo=takePart(id);
            const url=photo?table+photo.id+'/sprite?key='+photo.key+(photo.pose?'&pose='+photo.pose:''):path+'/'+id+'/sprite';
            const image=await loadDrawing(await request(url));
            if(cache.size>=8)cache.delete(cache.keys().next().value);
            cache.set(id,image);
          }
          actions.push(cache.get(id));
        }
        drawings={actions,slots:Object.fromEntries(Object.keys(moves).map(key=>[key,ids.indexOf(next[key])]))};
      }
      current=focus;cast=drawings;selected=next;
      return true;
    }catch(error){
      fail(error.message);
      return false;
    }finally{
      loading=false;root.inert=false;refresh();
      active?.focus({preventScroll:true});
    }
  }
  function show(key){
    if(!selected?.[key]||current===key)return;
    current=key;refresh();
  }
  for(const [key,label] of Object.entries(moves)){
    const box=document.createElement('label'),select=document.createElement('select');
    const fallback=key==='idle'?'Studio runner':key==='fall'?'Continue jump':'Use standing';
    select.add(new Option(fallback,''));
    select.dataset.lvMove=key;
    select.onfocus=()=>show(key);
    select.onchange=async()=>{
      const next={idle:null,run:null,jump:null,fall:null,...selected,[key]:select.value||null};
      if(await choose(next.idle?next:null,key))changed();
    };
    choices.set(key,select);
    const field=document.createElement('label'),mask=document.createElement('select');
    mask.dataset.lvMask=key;field.hidden=true;
    for(const [value,title] of Object.entries(cutouts))mask.add(new Option(title,value));
    backgrounds.set(key,mask);
    mask.onfocus=()=>show(key);
    mask.onchange=async()=>{
      const photo=takePart(selected?.[key]);
      if(photo&&await choose({...selected,[key]:takeKey(photo.id,mask.value,photo.pose)},key))changed();
    };
    field.append(label+' background',mask);
    const row=document.createElement('label'),frozen=document.createElement('select');
    row.hidden=true;frozen.dataset.lvHold=key;
    frozen.onfocus=()=>show(key);
    frozen.onchange=async()=>{
      const photo=takePart(selected?.[key]);
      if(photo&&await choose({...selected,[key]:takeKey(photo.id,photo.key,Number(frozen.value))},key))changed();
    };
    holds.set(key,frozen);row.append(label+' timing',frozen);
    box.append(label,select);controls.append(box,field,row);
  }
  more.onclick=async()=>{
    more.disabled=true;
    try{
      const data=await request(path+'/history/'+before);
      before=data.before;list(data.rows);
      if(!before)choices.get('idle').focus();
    }catch(error){fail(error.message);}
    finally{more.disabled=false;}
  };
  function appendSets(batch){
    for(const item of batch.rows){
      if(players.has(item.id))continue;
      players.set(item.id,item);setChoice.add(new Option(item.name,item.id));
    }
    el('player-sets').hidden=!players.size;
    sets.before=batch.before;moreSets.hidden=!batch.before;
  }
  moreSets.onclick=async()=>{
    moreSets.disabled=true;
    try{
      appendSets(await request(root.dataset.project+'/levels?morePlayers='+sets.before));refresh();
      if(!sets.before)setChoice.focus();
    }catch(error){fail(error.message);}
    finally{moreSets.disabled=false;}
  };
  setChoice.onchange=async()=>{
    const next=players.get(setChoice.value);
    if(!next){refresh();return;}
    loading=true;root.inert=true;
    try{
      const data=await request(root.dataset.project+'/levels?actions='+next.id);
      list(data.rows);
      loading=false;
      if(await choose(data.actor))changed();
    }catch(error){fail(error.message);refresh();}
    finally{loading=false;root.inert=false;setChoice.focus({preventScroll:true});}
  };
  appendSets(sets);list(rows);refresh();
  return {choose,selection:()=>selected,cast:()=>cast,busy:()=>loading,stop};
}
