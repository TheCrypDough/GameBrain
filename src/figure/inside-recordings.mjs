import {tableRead} from './inside-table.mjs';
import {cueNames,cueKeys,linePin,sameLine} from './inside-voice.mjs';
import {sampleRate,perFrame} from './stage-voice.mjs';
import {soundtrack} from './inside-player.mjs';

async function load(pin,key){
  const response=await fetch(location.pathname+'?audio=line',{method:'POST',redirect:'error',
    headers:{accept:'application/json'},body:new URLSearchParams({version:pin.version,line:pin.line,key})});
  const type=response.headers.get('content-type')??'';
  if(type.includes('application/json'))throw Error((await response.json()).error||'Check this recording.');
  if(!response.ok||type!=='application/octet-stream')throw Error('Reopen the project and check this recording.');
  const pcm=new Int16Array(await response.arrayBuffer());
  const frames=atob(response.headers.get('X-GameBrain-Poses')??'');
  if(!pcm.length||pcm.length>24*sampleRate||frames.length*perFrame!==pcm.length*2)
    throw Error('This recording is incomplete. Check the pinned file.');
  const mouths=Array.from({length:frames.length/2},(_,i)=>[frames.charCodeAt(i*2),frames.charCodeAt(i*2+1)]);
  return {pcm,mouths};
}

export function voiceDesk(spec,{el,changed,pause,busy}){
  const box=el('booth');
  if(!box)return {sync(){},silence(){},clear(){},restore(){},lines(){},sounds(){return {};}};
  const part=el('part'),list=el('sample'),play=el('hear'),attach=el('assign'),remove=el('clear-voice');
  const inspect=el('rescan'),message=el('listening'),form=el('build');
  const permission=form?.elements.namedItem('includeLines');
  const sample=soundtrack();
  let playbook,ticket=0,preview,restoring=false,loaded=false,lastApproval;
  const entries=new Map(),names=new Map();
  for(const [key,pin] of Object.entries(spec.lines??{}))entries.set(key,{pin});
  function matching(key,view=playbook){
    const entry=entries.get(key);
    return entry&&sameLine(view,key,entry.pin)?entry:null;
  }
  function current(){
    return cueKeys.filter(key=>matching(key)?.clip);
  }
  function lines(view){
    if(restoring)throw Error('Let the recordings finish loading first.');
    const keys=cueKeys.filter(key=>matching(key,view)?.clip);
    return keys.length?Object.fromEntries(keys.map(key=>[key,entries.get(key).pin])):undefined;
  }
  function sounds(){
    return Object.fromEntries(current().map(key=>[key,entries.get(key).clip]));
  }
  const table=tableRead(spec,{el,busy,
    halt(){pause();silence();},
    pinned:(key,job)=>matching(key)?.job===job,
    async keep(key,pin,info,job,before){
      const clip=await load(pin,key);
      if(busy()||playbook!==before||!sameLine(playbook,key,pin))return false;
      if(!names.has(pin.version)){
        names.set(pin.version,info.label);
        list.add(new Option(info.label,pin.version));
      }
      entries.set(key,{pin,clip,job});part.value=key;
      choose();changed();return true;
    }
  });
  function silence(){
    ticket++;
    sample.stop();
  }
  function reset(){
    silence();preview=undefined;
    attach.disabled=true;message.textContent='';
  }
  function panel(){
    const key=part.value;
    const entry=entries.get(key);
    const text=playbook?.talk;
    const fixed=matching(key);
    const name=names.get(entry?.pin.version)??'Saved recording';
    el('who').textContent=key==='choice'?'You':text?.name??'Character';
    el('excerpt').textContent=text?.[key]??'Finish the conversation and check the choices below.';
    el('using').textContent=!entry?'Text only':!fixed?'Earlier take held back · '+name:
      entry.error?'Unavailable · '+entry.error:entry.clip?'In use · '+name:'Loading…';
    remove.hidden=!entry;
    play.disabled=restoring||!list.value||!text||!window.AudioContext;
    const active=current();
    el('spoken').textContent='· '+active.length+' of 4';
    for(const option of part.options){
      const id=option.value;
      option.textContent=cueNames[id]+(active.includes(id)?' · Voiced':entries.has(id)?' · Held':'');
    }
    const held=cueKeys.filter(id=>entries.has(id)&&!active.includes(id));
    const notice=restoring?'Restoring the cast…':!held.length?'':'Held out of play and the next save · '+
      held.map(id=>cueNames[id]).join(', ')+'. Check the words, speaker and pinned recording.';
    for(const node of [el('stale'),el('line-notice')])if(node){
      node.hidden=!notice;node.textContent=notice;
    }
    if(permission){
      const now=JSON.stringify(active.map(id=>[id,entries.get(id).pin]));
      if(lastApproval!==now)permission.checked=false;
      lastApproval=now;
      permission.disabled=el('line-permission').hidden=!active.length;
      permission.required=!!active.length;
      el('agree-lines').textContent='Include the full audio for '+active.map(id=>cueNames[id]).join(', ')+
        '. I have listened and have permission to use these recordings.';
    }
  }
  function sync(next){
    if(!next||next.slot!==playbook?.slot||JSON.stringify(next.talk)!==JSON.stringify(playbook?.talk))reset();
    playbook=next;table.sync(next);
    panel();
  }
  function choose(){
    reset();
    list.value=entries.get(part.value)?.pin.version??'';
    panel();
  }
  async function refresh(){
    if(inspect.disabled)return;
    inspect.disabled=true;reset();
    try{
      const response=await fetch(location.pathname+'?audio=list',{redirect:'error',headers:{accept:'application/json'}});
      if(!response.ok)throw Error();
      const {rows}=await response.json();
      names.clear();
      list.replaceChildren(new Option('Choose a recording',''));
      for(const {id,title,label} of rows){
        const name=title+' · '+label;
        names.set(id,name);
        list.add(new Option(name,id));
      }
      loaded=true;choose();
      if(!rows.length)message.textContent='Pin your first spoken line in the project Library, then refresh.';
    }catch{message.textContent='Reopen this scene to check the project Library.';}
    finally{inspect.disabled=false;}
  }
  part.onchange=choose;
  list.onchange=()=>{reset();panel();};
  inspect.onclick=refresh;
  box.ontoggle=()=>{
    if(!box.open){silence();table.pause();}
    else if(!loaded)void refresh();
  };
  play.onclick=async()=>{
    if(busy()||!playbook?.talk||play.disabled)return;
    reset();pause();table.pause();
    const request=ticket,key=part.value;
    try{
      const pin=linePin(playbook,key,list.value);
      sample.enable();
      message.textContent='Checking the take…';
      const clip=await load(pin,key);
      if(request!==ticket||busy()||!sameLine(playbook,key,pin))return;
      sample.say(clip,true);
      preview={key,pin,clip};
      attach.disabled=false;
      message.textContent=(clip.pcm.length/sampleRate).toFixed(1)+' s · Check the words and who is speaking.';
    }catch(e){if(request===ticket)message.textContent=e.message;}
  };
  attach.onclick=()=>{
    if(!preview||busy()||restoring)return;
    const {key,pin,clip}=preview;
    if(part.value!==key||list.value!==pin.version||!sameLine(playbook,key,pin))return;
    entries.set(key,{pin,clip});reset();changed();
    message.textContent='Ready. Take control and talk to hear the line.';
  };
  remove.onclick=()=>{
    if(busy()||restoring)return;
    entries.delete(part.value);choose();changed();
    message.textContent='This line will appear as text only.';
  };
  for(const action of ['play','skip','restart','back'])el(action).addEventListener('click',()=>{silence();table.pause();});
  window.addEventListener('blur',()=>{silence();table.pause();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)silence();});
  window.addEventListener('pagehide',event=>{silence();if(!event.persisted)sample.close();});
  return {sync,silence(){silence();table.pause();},sounds,lines,
    changed(){return restoring||JSON.stringify(spec.lines)!==JSON.stringify(lines());},
    clear(){entries.clear();choose();},
    async restore(){
      if(!entries.size)return;
      restoring=true;panel();
      for(const [key,item] of entries){
        try{item.clip=await load(item.pin,key);}catch(error){item.error=error.message;}
      }
      restoring=false;panel();
      if(entries.size&&!current().length)box.open=true;
    }
  };
}
