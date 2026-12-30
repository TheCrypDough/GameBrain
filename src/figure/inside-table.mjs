import {matchVoice} from '../match-voice.mjs';
import {cueKeys,cueNames,linePin} from './inside-voice.mjs';

async function ask(query,data){
  const response=await fetch(location.pathname+'?'+query,{redirect:'error',headers:{accept:'application/json'},
    ...(data&&{method:'POST',body:new URLSearchParams({data:JSON.stringify(data)})})});
  if(!response.headers.get('content-type')?.includes('application/json'))throw Error('Reopen the project to check your access.');
  const info=await response.json();
  if(!response.ok)throw Error(info.error??'Check the recording mission.');
  return info;
}

export function tableRead(spec,{el,halt,busy,keep,pinned}){
  const box=el('table'),notice=el('session'),link=el('mission'),list=el('recent-reads');
  const button=el('record'),refresh=el('table-refresh'),details=el('reads');
  const panel=el('casting');
  const refreshCasting=matchVoice(el('partner').closest('label'),spec.base,()=>[
    {label:el('character').textContent,voice:el('partner'),pace:el('partner-pace')},
    {label:'Your character',voice:el('player'),pace:el('player-pace')}
  ]);
  let current,access,mission=spec.tableId,loading=false,previous,token;
  const rows=[];
  function pause(except){
    for(const player of details.querySelectorAll('audio'))if(player!==except)player.pause();
  }
  const same=(reading,row)=>current?.talk&&current.slot===reading.slot&&current.talk[row.key]===row.line&&
    (row.key==='choice'||current.talk.name===row.who);
  function enabled(){
    const blocked=loading||busy();
    refresh.disabled=list.disabled=blocked;
    button.disabled=blocked||panel.hidden||!current?.talk;
    for(const {item,row,reading} of rows){
      const matches=same(reading,row);
      const long=row.ms>24000;
      const used=matches&&pinned(row.key,row.job);
      item.disabled=blocked||!matches||long||used;
      item.textContent=long?'Over 24 s · Shorten this line':!matches?'Different line or performer':
        used?'In this draft':'Pin and use this take';
    }
  }
  function sync(play){
    const fresh=current?.slot!==play?.slot||JSON.stringify(current?.talk)!==JSON.stringify(play?.talk);
    current=play;
    if(fresh){
      pause();
      const lines=el('rehearsal');
      lines.replaceChildren();
      el('character').textContent=play?.talk?.name??'Character';
      refreshCasting();
      if(play?.talk)for(const key of cueKeys){
        const title=document.createElement('dt'),line=document.createElement('dd');
        title.textContent=cueNames[key];line.dir='auto';line.textContent=play.talk[key];
        lines.append(title,line);
      }else lines.textContent='Complete the conversation and check your choices.';
    }
    enabled();
  }

  function showLink(){
    link.hidden=!mission;
    if(mission)link.href=spec.base+'/missions/'+encodeURIComponent(mission);
  }
  function clear(){
    pause();rows.length=0;details.replaceChildren();
  }
  function history(reading){
    clear();
    const label=document.createElement('p');
    const complete=reading.readings.filter(row=>row.job).length;
    label.textContent=complete+' of 4 ready. '+
      (complete?'Listen first. Each choice pins a copy to the project Library and replaces the recording for that line. ':
        'Keep this editor open. Check the mission in another tab, then come back for the takes.');
    details.append(label);
    for(const row of reading.readings){
      const panel=document.createElement('section');
      panel.dataset.ipReading=row.key;
      const heading=document.createElement('strong'),line=document.createElement('p'),meta=document.createElement('small');
      heading.textContent=cueNames[row.key]+' · '+row.who;
      line.dir='auto';line.textContent=row.line;
      meta.textContent=row.voice+' · '+row.pace+' · '+(row.job?(row.ms/1000).toFixed(1)+' s':row.state);
      panel.append(heading,line,meta);
      details.append(panel);
      if(!row.job)continue;
      const player=document.createElement('audio');
      player.controls=true;player.preload='metadata';
      player.setAttribute('aria-label','Listen to '+cueNames[row.key]);
      player.src=spec.base+'/content/voice/'+encodeURIComponent(row.job)+'/preview';
      player.onplay=()=>{halt();pause(player);};
      const item=document.createElement('button');
      item.type='button';
      rows.push({item,row,reading});
      item.onclick=async()=>{
        if(loading||busy()||!same(reading,row))return;
        loading=true;enabled();pause();halt();
        const {key,who,line,job}=row;
        const slot=reading.slot;
        const before=current;
        notice.textContent='Pinning '+cueNames[key]+'…';
        try{
          const info=await ask('audio=keep',{id:reading.id,slot,key,line,who,job});
          const pin=linePin(before,key,info.version);
          if(current!==before||busy()||!await keep(key,pin,info,job,before)){
            notice.textContent='Pinned in your Library. This draft changed, so its recording is untouched.';return;
          }
          notice.textContent='Added '+cueNames[key]+'. Take control to try it.';
        }catch(e){notice.textContent=e.message;}
        finally{loading=false;enabled();}
      };
      panel.append(player,item);
    }
  }
  async function open(){
    showLink();clear();
    if(mission)history(await ask('reading='+encodeURIComponent(mission)));
  }
  function choices(data){
    access=data;
    const voices=data.choices;
    for(const name of ['partner','player']){
      const field=el(name),older=field.value;
      field.replaceChildren();
      for(const voice of voices)field.add(new Option(voice.label,voice.id));
      if(voices.some(v=>v.id===older))field.value=older;
      else if(name==='player'&&voices.length>1)field.selectedIndex=1;
    }
    refreshCasting();
    panel.hidden=!data.scope||!voices.length||!data.storage;
    el('table-access').hidden=!!data.scope;
    const auto=data.scope?.mode==='yolo';
    button.textContent=auto?'Record four lines':'Prepare four lines for approval';
    el('available').textContent=!data.storage?'This host needs voice storage and the Library.':
      !voices.length?'Run Studio with Kokoro or eSpeak NG and FFmpeg. You can still choose a pinned recording below.':
      !data.scope?'Allow Render for the Voice and Narration Specialist in this project.':
      !data.dispatch?'Automatic dispatch is off on this host. New missions will wait.':
      auto?'Automatic mode is on. Recording starts when you submit.':'Review and approve the mission before recording starts.';
    list.replaceChildren();
    if(mission&&!data.recent.some(row=>row.id===mission))list.add(new Option('Opened table read',mission));
    for(const [i,row] of data.recent.entries()){
      const voice=row.partner+' / '+row.player;
      list.add(new Option((i+1)+' · '+row.title+' · '+voice,row.id));
    }
    if(mission)list.value=mission;
    else mission=list.value;
    el('library-reads').hidden=!list.length;
  }
  async function check(all=true){
    if(loading||busy())return;
    loading=true;enabled();
    notice.textContent='Checking local voices and performances…';
    try{
      if(all)choices(await ask('audio=table'));
      await open();
      notice.textContent='';
    }catch(e){notice.textContent=e.message;}
    finally{loading=false;enabled();}
  }
  button.onclick=async()=>{
    if(button.disabled||!access?.scope||busy())return;
    const cast=key=>({id:el(key).value,pace:el(key+'-pace').value});
    const draft={scopeId:access.scope.id,slot:current.slot,talk:current.talk,partner:cast('partner'),player:cast('player')};
    const stamp=JSON.stringify(draft);
    if(stamp!==previous){token=crypto.randomUUID();previous=stamp;}
    loading=true;enabled();pause();halt();
    notice.textContent='Preparing the two parts…';
    try{
      const saved=await ask('audio=cast',{...draft,requestId:token});
      mission=saved.id;showLink();
      choices(await ask('audio=table'));
      await open();
      notice.textContent=access.scope?.mode==='yolo'?'Table read queued. Check for takes as they finish.':
        'Open the mission in a new tab to review and approve.';
      link.focus();
    }catch(e){notice.textContent=e.message;}
    finally{loading=false;enabled();}
  };
  refresh.onclick=()=>check();
  list.onchange=()=>{mission=list.value;void check(false);};
  box.ontoggle=()=>{
    if(!box.open)pause();
    else if(!access)void check();
  };
  if(spec.tableId){
    el('booth').open=box.open=true;
    notice.textContent='This copy uses the original film, these actors and the four lines. Your earlier directions stay in their own draft.';
  }
  return {sync,pause};
}
