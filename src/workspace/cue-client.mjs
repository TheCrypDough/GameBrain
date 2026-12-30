import {captionText,webVtt,subRip} from './caption-text.mjs';
import {firstTrack,nextCue,cueFileLimit,cueLimit,validateTrack,readTrack,seconds,trackFile,lastTime} from './screen-cues.mjs';
import {monitor} from './cue-monitor.mjs';
import {saveText} from './deliveries.mjs';

export function tryOnScreen(root){
  const dialog=root.querySelector('[data-cues]');
  if(!dialog)return;
  const el=key=>dialog.querySelector('[data-sc="'+key+'"]');
  const message=(msg,node=el('file-error'))=>{node.textContent=msg;node.hidden=!msg;};
  const report=msg=>{el('state').textContent=msg;};
  const screen=monitor(el,message);
  const notes=[],list=el('list');
  let track=firstTrack(),index=0,valid=false,pending,source,baseline,editing,openedBy,pick=0;
  const current=()=>track.cues[index];
  const copy=()=>({track:structuredClone(track),index,source});
  function remember(input){
    if(!input||input!==editing){
      if(notes.length===32)notes.shift();
      notes.push(copy());
    }
    editing=input;
    report('');
    message('');
  }
  function refresh(){
    const cue=current();
    const previous=track.cues[index-1];
    let problem='';
    try{validateTrack(track);}catch(error){problem=error.message;}
    valid=!problem;
    message(problem,el('error'));
    const locked=!valid||track.cues.length===cueLimit||track.cues.at(-1).end===lastTime;
    el('new').disabled=el('append').disabled=locked;
    for(const action of ['save','srt','vtt','studio'])el(action).disabled=!valid;
    el('undo').disabled=!notes.length;
    el('delete').disabled=track.cues.length===1;
    el('event').hidden=track.mode!=='hint'&&valid;
    el('trigger').textContent=track.mode==='hint'?'Trigger event':'Play this cue';
    el('copy').hidden=true;
    el('plain').value='';
    const ms=cue.end-cue.start;
    const count=[...cue.text.replaceAll('\n','')].length;
    const pace=ms>0?`${ms/1000} s · ${count} characters · ${(count*1000/ms).toFixed(1)} per second`:'';
    const guide=track.mode==='hint'?'Use the event name to find this hint in the cues file.':'Read it aloud. Allow time to look back at the picture.';
    el('pace').textContent=valid?pace+' · '+guide:previous?'Previous end · '+previous.end/1000+' s':'';
    list.options[index].textContent=label(cue,index);
    screen.show(track,cue,valid);
  }
  function label(cue,i){return (i+1)+' / '+track.cues.length+'  ·  '+(cue.text.trim().slice(0,58)||'New cue');}
  function select(){
    editing=undefined;
    const cue=current();
    list.replaceChildren(...track.cues.map((row,i)=>new Option(label(row,i),String(i))));
    list.value=String(index);
    for(const key of ['mode','frame'])el(key).value=track[key];
    for(const key of ['start','end'])el(key).value=Number.isFinite(cue[key])?cue[key]/1000:'';
    el('words').value=cue.text;
    el('key').value=cue.key;
    refresh();
  }
  function append(text){
    index=track.cues.length;
    track.cues.push(nextCue(track.cues,text));
    select();
  }
  for(const key of ['words','key','start','end','mode','frame']){
    const input=el(key);
    input.onblur=()=>{editing=undefined;};
    input.oninput=()=>{
      remember(input);
      if(key==='words')current().text=input.value;
      else if(key==='mode'||key==='frame')track[key]=input.value;
      else if(key==='key')current().key=input.value;
      else current()[key]=seconds(input.value);
      refresh();
    };
  }
  list.onchange=()=>{index=Number(list.value);select();};
  el('new').onclick=()=>{remember();append('');el('words').focus();};
  el('delete').onclick=()=>{
    remember();
    track.cues.splice(index,1);
    index=Math.min(index,track.cues.length-1);
    select();
    list.focus();
  };
  el('undo').onclick=()=>{
    ({track,index,source}=notes.pop());
    report('Restored the previous edit.');
    message('');
    select();
  };
  function offer(value){
    pending=value;
    const incoming=el('incoming');
    el('offer').hidden=!value;
    incoming.textContent='';
    if(!value)return;
    const file=typeof value!=='string';
    el('append').hidden=file;
    incoming.textContent=file?'Open '+value.cues.length+' cues starting with “'+value.cues[0].text+'”?':value;
  }
  el('append').onclick=()=>{
    remember();
    source=pending;
    append(pending);
    offer();
    el('words').focus();
  };
  el('replace').onclick=()=>{
    remember();
    if(typeof pending==='string'){
      source=pending;
      track={...track,cues:[]};
      append(pending);
    }else{
      track=pending;
      source=undefined;
      index=0;
      select();
    }
    offer();
    el('words').focus();
  };
  el('ignore').onclick=()=>{offer();el('words').focus();};
  el('load').onclick=()=>el('pick').click();
  el('pick').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if(!file)return;
    const id=++pick;
    message('');
    offer();
    try{
      if(file.size>cueFileLimit)throw Error('Choose a cues file up to 96 KB.');
      const next=readTrack(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
      if(id!==pick)return;
      offer(next);
      el('ignore').focus();
    }catch(error){if(id===pick)message(error.message);}
  };
  el('save').onclick=()=>{
    saveText(trackFile(track),'application/json','GameBrain-cues.json');
    report('Cues file requested. Check your downloads before leaving.');
  };
  el('vtt').onclick=()=>saveText(webVtt(track),'text/vtt','GameBrain-subtitles.vtt');
  el('srt').onclick=()=>saveText(subRip(track),'application/x-subrip','GameBrain-subtitles.srt');
  el('studio').onclick=()=>{
    el('plain').value=captionText(track.cues);
    el('copy').hidden=false;
    el('plain').focus();
    el('plain').select();
  };
  el('clipboard').onclick=async()=>{
    const text=el('plain').value;
    try{
      await navigator.clipboard.writeText(text);
      if(el('plain').value===text)report('Copied. Paste into Caption cues, then save the captions.');
    }catch{
      el('plain').focus();
      el('plain').select();
      report('Copy the selected text using your device’s copy command.');
    }
  };
  el('close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    pick++;
    screen.pause();
    if(!openedBy?.isConnected){
      const replacement=[...root.querySelectorAll('[data-sc-source]')].find(node=>node.dataset.scSource===openedBy?.dataset.scSource);
      replacement?.focus();
    }
  });
  root.addEventListener('click',event=>{
    const button=event.target.closest('[data-sc-source]');
    if(!button)return;
    openedBy=button;
    const item=button.closest('[data-delivery]')?.querySelector('[data-piece]');
    const text=item?JSON.parse(item.dataset.piece).fields.material:button.closest('dd')?.previousElementSibling?.textContent;
    message('');
    if(!track.cues.length){
      source=text;
      append(text??'');
      baseline=trackFile(track);
    }else if(text&&text!==source)offer(text);
    else offer();
    dialog.showModal();
    dialog.scrollTop=0;
    if(pending)el('ignore').focus();
  });
  window.addEventListener('beforeunload',event=>{
    if(baseline&&baseline!==trackFile(track)){event.preventDefault();event.returnValue=true;}
  });
}
