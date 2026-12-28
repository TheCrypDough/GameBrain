import {cueFor,cueLimit,cueSamples,cueTypes} from './stage-cues.mjs';
import {perFrame} from './stage-voice.mjs';

function shape(tag,attrs){
  const item=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))item.setAttribute(key,String(value));
  return item;
}

function timelineButton(index,select){
  const item=document.createElement('button'),label=document.createElement('span');
  const track=shape('svg',{viewBox:'0 0 576 12',preserveAspectRatio:'none','aria-hidden':true});
  const clip=shape('rect',{rx:2,height:8,y:2,fill:'currentColor'});
  const cursor=shape('rect',{width:4,height:12,fill:'#ffffff'});
  track.append(clip,cursor);
  item.append(label,track);
  item.type='button';
  item.onclick=()=>select(index);
  return {item,label,clip,cursor};
}

export function soundDesk({el,all,state,change,lines,seek,hear,tab}){
  const ui=k=>el('fx-'+k),kind=ui('kind'),pin=ui('version'),list=ui('list');
  const fields=[...all('cue-field')],rows=[];
  const here=()=>state().plan.cues?.[selected];
  let selected=0,lastPlan,lastMix,previous;
  const external=()=>['clip','bed'].includes(kind.value);
  function pick(i){
    if(state().busy)return;
    selected=i;
    seek(here().at);
  }
  function supply(){
    const full=(state().plan.cues?.length??0)>=cueLimit;
    const needs=external()&&!pin.value;
    ui('file').hidden=!external();
    ui('add').disabled=full||needs;
    ui('replace').disabled=!!needs;
    ui('replace').hidden=!here();
    ui('copy').disabled=full;
  }
  function put(replace,copy){
    const {frame,plan,clock}=state();
    const from=here();
    const next=copy?{...from,at:frame}:cueFor(kind.value,replace?from.at:frame,clock.frames,pin.value);
    const index=replace?selected:(plan.cues?.length??0);
    if(replace)Object.assign(next,{at:from.at,volume:from.volume,muted:from.muted,duck:from.duck});
    const prior=selected;
    selected=index;
    change(({plan})=>{(plan.cues??=[])[index]=next;});
    if(state().plan===plan)selected=prior;
  }
  const edit=fn=>change(({plan})=>fn(plan.cues[selected]));
  kind.onchange=pin.onchange=supply;
  ui('add').onclick=()=>put(false,false);
  ui('copy').onclick=()=>put(false,true);
  ui('replace').onclick=()=>put(true,false);
  ui('start').onclick=()=>edit(c=>{c.at=state().frame;});
  ui('hear').onclick=()=>{
    const c=here(),{clock}=state();
    hear(Math.max(0,c.at-6),Math.min(c.at+audible(c)+6,clock.frames));
  };
  ui('delete').onclick=()=>{
    const before=selected;
    change(({plan})=>{
      plan.cues.splice(before,1);
      if(!plan.cues.length)delete plan.cues;
    });
    (rows[selected]?.item??kind).focus();
  };
  el('mix-edit').onclick=()=>{tab('cues');kind.focus();};
  for(const field of fields){
    const name=field.dataset.fsCueField;
    field.onchange=()=>{
      if(!field.value||!field.validity.valid){
        field.value=here()[name]+(name==='at'?1:0);
        return;
      }
      edit(c=>{c[name]=field.valueAsNumber-(name==='at'?1:0);});
    };
  }
  for(const name of ['duck','muted','loop']){
    ui(name).onchange=()=>edit(c=>{c[name]=ui(name).checked;});
  }
  function label(c){
    const src=c.version&&[...el('line').options].find(o=>o.value===c.version);
    return src?.textContent??(c.version?'Missing source':cueTypes[c.kind][0]);
  }
  function audible(c){
    return c.version&&lines.mix()?Math.ceil(cueSamples(c,lines.sources.get(c.version),perFrame)/perFrame):c.length;
  }
  function sync(){
    const {plan,frame,clock,busy}=state(),cues=plan.cues??[],mix=lines.mix();
    const limit=clock.frames;
    selected=Math.min(Math.max(0,cues.length-1),selected);
    if(lastPlan!==plan||lastMix!==mix||previous!==selected){
      lastPlan=plan;lastMix=mix;previous=selected;
      ui('edit').hidden=!cues.length;
      ui('hint').hidden=!!cues.length;
      ui('count').textContent=cues.length+' / '+cueLimit;
      supply();
      while(rows.length>cues.length)rows.pop().item.remove();
      for(const [i,c] of cues.entries()){
        if(i>=rows.length){
          const row=timelineButton(i,pick);
          list.append(row.item);
          rows.push(row);
        }
        const {item,clip,label:title}=rows[i];
        const end=Math.min(limit,c.at+audible(c));
        title.textContent=(c.muted?'Muted · ':'')+label(c)+' · '+(end>c.at?'f'+(c.at+1)+'–'+end:'Outside scene');
        item.setAttribute('aria-pressed',String(selected===i));
        clip.setAttribute('x',String(c.at*576/limit));
        clip.setAttribute('width',String(Math.max(0,end-c.at)*576/limit));
        clip.setAttribute('opacity',c.muted?'.32':'1');
      }
      const c=here();
      if(c){
        const pinned=!!c.version;
        ui('loop-row').hidden=ui('trim').hidden=!pinned;
        for(const field of fields){
          const key=field.dataset.fsCueField;
          if(key!=='trim'||pinned)field.value=c[key]+(key==='at'?1:0);
        }
        for(const key of ['duck','muted','loop'])ui(key).checked=!!c[key];
        const length=audible(c);
        const remaining=limit-c.at;
        ui('status').textContent=remaining<=0?'Starts after the scene. Choose an earlier frame.':
          length>remaining?'The scene ends after '+remaining+' frames of this cue.':
          length<c.length?'Recording ends after '+length+' frames. Turn on Repeat to fill the cue.':
          'Cue '+(selected+1)+' · '+(Math.min(remaining,length)/24).toFixed(2)+' seconds at 24 fps';
      }
    }
    for(const row of rows)row.cursor.setAttribute('x',String(frame*576/limit));
    if(cues.length){
      ui('start').disabled=here().at===frame;
      ui('hear').disabled=busy||!mix||here().at>=limit||here().muted;
    }
  }
  return {sync};
}
