import {readTrack,cueFileLimit} from '../workspace/caption-text.mjs';
import {hintMonitor} from './hint-player.mjs';

export function editHints(root,changed){
  const data=root.querySelector('[data-lv-coaching]');
  if(!data)return;
  const get=key=>root.querySelector('[data-hint-'+key+']');
  const monitor=hintMonitor(root);
  const actions=get('event'),words=get('words'),duration=get('duration'),info=get('info');
  const labels=new Map(Array.from(actions.options,option=>[option.value,option.textContent]));
  const assigned=new Map(JSON.parse(data.dataset.lvCoaching).map(row=>[row.event,row]));
  data.remove();
  const rows=()=>Array.from(assigned.values()).sort((a,b)=>a.event<b.event?-1:1);
  const initial=JSON.stringify(rows());
  const selected=()=>assigned.get(actions.value);
  const changedLine=()=>words.value!==(selected()?.text??'')||duration.valueAsNumber!==(selected()?.ms??3000)/1000;
  function edit(){
    const pending=changedLine();
    actions.disabled=pending;
    get('cancel').hidden=!pending;
    get('apply').disabled=!pending;
    get('remove').hidden=pending||!selected();
    get('test').disabled=!words.value.trim();
    get('copy').disabled=pending;
    for(const button of get('list').querySelectorAll('button'))button.disabled=pending;
    info.textContent=pending?(words.value.length>120?'Shorten the line by '+(words.value.length-120)+' characters.':
      'Set this hint or discard the edit before changing actions.'):'';
    root.toggleAttribute('data-hints-changed',pending||initial!==JSON.stringify(rows()));
    changed();
  }
  function choose(){
    words.value=selected()?.text??'';
    duration.value=(selected()?.ms??3000)/1000;
    get('apply').textContent=selected()?'Update hint':'Set hint';
    edit();
  }
  function draw(){
    const items=rows();
    monitor.assign(items);
    get('count').textContent=items.length?' · '+items.length+' assigned':' · Teach as people play';
    for(const option of actions.options)option.textContent=labels.get(option.value)+(assigned.has(option.value)?' ✓':'');
    get('list').replaceChildren(...items.map(row=>{
      const li=document.createElement('li'),button=document.createElement('button');
      button.type='button';
      button.textContent=labels.get(row.event)+' · '+row.ms/1000+' s';
      button.onclick=()=>{actions.value=row.event;choose();words.focus();};
      li.append(button,' ',row.text);
      return li;
    }));
    choose();
  }
  function use(save){
    const text=words.value.trim(),ms=Math.round(duration.valueAsNumber*1000);
    if(!text||text.length>120||!text.isWellFormed()||/\p{Cc}/u.test(text)){
      info.textContent='Enter one plain line of up to 120 characters.';
      words.focus();return;
    }
    if(!duration.validity.valid||!Number.isSafeInteger(ms)||ms<500||ms>15000){
      info.textContent='Use 0.5 to 15 seconds, with up to three decimal places.';
      duration.focus();return;
    }
    const row={event:actions.value,text,ms};
    if(!save){monitor.preview(row);return;}
    assigned.set(row.event,row);
    draw();
    info.textContent='Hint set for '+labels.get(row.event)+'. Try it in play, then save the level.';
  }
  get('apply').onclick=()=>use(true);
  get('test').onclick=()=>use(false);
  get('remove').onclick=()=>{assigned.delete(actions.value);draw();info.textContent='Hint removed from this draft.';};
  get('cancel').onclick=choose;
  actions.onchange=choose;
  words.oninput=duration.oninput=edit;
  pickLine(get,cue=>{
    if(changedLine())return;
    words.value=cue.text.replaceAll('\n',' ');
    const span=cue.end-cue.start;
    duration.value=Math.max(500,Math.min(span,15000))/1000;
    edit();
    if(span<500||span>15000)info.textContent+=' Duration adjusted to '+duration.value+' s.';
    words.focus();
  });
  draw();
  return ()=>{
    if(changedLine()){
      get('edit').open=true;words.focus();
      throw Error('Set the pending hint or discard the edit before saving.');
    }
    return rows();
  };
}

function pickLine(get,copy){
  let cues=[],generation=0;
  const file=get('file'),choice=get('choice'),sample=get('sample'),read=get('read');
  const line=()=>cues[Number(choice.value)];
  choice.onchange=()=>{
    const cue=line();
    sample.textContent=cue.text+' · '+(cue.end-cue.start)/1000+' s';
  };
  get('copy').onclick=()=>{if(line())copy(line());};
  file.onchange=async()=>{
    const id=++generation,track=file.files?.[0];
    choice.replaceChildren();sample.textContent='';cues=[];read.textContent='';
    get('lines').hidden=true;
    if(!track)return;
    try{
      if(track.size>cueFileLimit)throw Error('Choose a screen cues file up to 96 KB.');
      const bytes=await track.arrayBuffer();
      if(id!==generation)return;
      cues=readTrack(new TextDecoder('utf-8',{fatal:true}).decode(bytes)).cues;
      choice.replaceChildren(...cues.map((cue,i)=>new Option('Line '+(i+1)+' · '+cue.text.slice(0,48),i)));
      choice.onchange();
      get('lines').hidden=false;
      read.textContent='Only the line you set will go into the game.';
    }catch(error){
      if(id===generation)read.textContent=error.message;
    }
  };
}
