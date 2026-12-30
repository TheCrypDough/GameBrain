import {arrangeReading,placeReading} from './stage-arrange.mjs';
import {matchVoice} from '../match-voice.mjs';
import {lineLimit} from './stage-voice.mjs';

const node=(name,text)=>{
  const el=document.createElement(name);
  if(text!==undefined)el.textContent=text;
  return el;
};

// The script is local to this open dialog until an explicit request. A
// bound cue becomes independent as soon as its text is changed.
function scriptEditor(get,actors,source){
  const rows=[],box=get('lines'),cue=get('cue'),script=get('script');
  const limit=actors.length*lineLimit;
  let changed=false;
  function label(){
    for(const [i,row] of rows.entries()){
      row.speaker.setAttribute('aria-label','Speaker for line '+(i+1));
      row.text.setAttribute('aria-label','Line '+(i+1));
      row.remove.setAttribute('aria-label','Remove line '+(i+1));
      row.caption.textContent=(i+1)+' · '+(row.link?row.link.name+' · Screenplay':'Draft for recording');
    }
    get('add').disabled=rows.length>=limit;
    get('quote').disabled=!source.length||rows.length>=limit;
    get('all').disabled=source.length>limit||rows.some(row=>row.text.value.trim());
  }
  function add(link,role,focus=true){
    const item=node('section'),speaker=node('select'),text=node('textarea'),remove=node('button','Remove');
    const caption=node('span'),header=node('div');
    item.className='tr-line';header.className='tr-heading';remove.type='button';
    for(const [i,name] of actors.entries())speaker.add(new Option(name,i?'b':'a'));
    speaker.value=role??(actors.length===2&&rows.at(-1)?.speaker.value==='a'?'b':'a');
    text.rows=2;text.dir='auto';text.maxLength=420;text.value=link?.text??'';
    text.placeholder='What does this person say?';
    const row={item,speaker,text,remove,caption,link};
    rows.push(row);header.append(caption,remove);item.append(header,speaker,text);box.append(item);
    text.oninput=()=>{row.link=null;changed=true;label();};
    speaker.onchange=()=>{changed=true;};
    remove.onclick=()=>{
      const i=rows.indexOf(row);
      item.remove();rows.splice(i,1);changed=true;label();
      (rows[i]?.text??rows[i-1]?.text??get('add')).focus();
    };
    label();
    if(focus){changed=true;text.focus();}
  }
  function reset(){
    rows.length=0;box.replaceChildren();changed=false;label();
  }
  get('reset').onclick=()=>{
    if(rows.some(r=>r.text.value.trim())&&!confirm('Clear the lines in this form? Recorded takes and screenplay pages stay saved.'))return;
    reset();add(null,'a',false);
  };
  get('add').onclick=()=>add();
  script.hidden=!source.length;
  for(const [i,line] of source.entries())cue.add(new Option((i+1)+'. '+line.name+' · '+line.text.slice(0,52).toWellFormed(),line.cue));
  get('quote').onclick=()=>{
    const line=source[cue.selectedIndex];
    if(!line)return;
    if(rows.some(row=>row.link?.cue===line.cue)){
      get('error').textContent='That line is already in the reading.';return;
    }
    if(!line.canRead){get('error').textContent='This line needs a shorter name or text. You can record a separate draft.';return;}
    get('error').textContent='';
    if(rows.length===1&&!rows[0].text.value.trim())reset();
    const same=rows.find(row=>row.link?.name===line.name);
    add(line,same?.speaker.value);
  };
  get('all').onclick=()=>{
    const names=[...new Set(source.map(row=>row.name))];
    if(names.length>actors.length||source.some(row=>!row.canRead)||
      names.some(name=>source.filter(row=>row.name===name).length>lineLimit)){
      get('error').textContent='Choose individual lines for this cast. Each performer can read up to four.';return;
    }
    get('error').textContent='';reset();
    for(const line of source)add(line,names.indexOf(line.name)?'b':'a',false);
    changed=true;rows[0]?.speaker.focus();
  };
  add(null,'a',false);
  function read(){
    if(!rows.length)throw Error('Write a line or add one from the screenplay.');
    const lines=rows.map(({speaker,text,link})=>{
      if(!text.value.trim()){text.focus();throw Error('Finish the empty line or remove it.');}
      return {role:speaker.value,text:text.value.trim(),...(link&&{cue:link.cue})};
    });
    const parts={};
    for(const role of new Set(lines.map(row=>row.role))){
      if(lines.filter(row=>row.role===role).length>lineLimit)throw Error('Use up to four lines for '+role.toUpperCase()+'.');
      parts[role]={id:get('voice="'+role+'"').value,pace:get('pace="'+role+'"').value};
    }
    return {parts,lines};
  }
  return {read,pending:()=>changed&&rows.some(r=>r.text.value.trim()),sent:()=>{changed=false;},
    discard:()=>{reset();add(null,'a',false);}};
}

export function tableDesk({base,path,setup,el,state,change,pause,request,tab}){
  const dialog=el('table');
  if(!dialog)return {pending:()=>false,entry:()=>{}};
  const get=k=>dialog.querySelector('[data-tr-'+k+']');
  const actors=[setup.lead,setup.partner].filter(Boolean).map((item,i)=>(i?'B':'A')+' · '+item.data.name);
  const source=el('dialogue')?JSON.parse(el('dialogue').dataset.fsDialogue).lines:[];
  const editor=scriptEditor(get,actors,source);
  const refreshCasting=matchVoice(get('new').querySelector('.fs-table-row'),base,()=>actors.map((label,i)=>({
    label,voice:get('voice="'+(i?'b':'a')+'"'),pace:get('pace="'+(i?'b':'a')+'"')
  })));
  const recent=get('recent'),status=get('status'),mission=get('mission'),tracks=get('tracks');
  let catalog,reading,active,working=false,token,draft;
  function stop(){
    for(const audio of tracks.querySelectorAll('audio'))audio.pause();
  }
  function finish(){
    if(working)return;
    if(editor.pending()&&!confirm('Discard the unsubmitted lines in this form? Your screenplay and saved recordings stay intact.'))return;
    if(editor.pending())editor.discard();
    dialog.close();
  }
  get('close').onclick=finish;
  dialog.oncancel=event=>{event.preventDefault();finish();};
  dialog.onclose=stop;
  const call=(action,body)=>request(path+'?readLines='+action,body&&{data:JSON.stringify(body)});
  async function run(title,action){
    if(working)return;
    const previous=document.activeElement;
    working=true;get('body').inert=true;get('close').disabled=true;
    status.textContent=title;stop();
    try{await action();}
    catch(error){
      status.textContent=error.message;
      if(dialog.open)status.scrollIntoView({block:'nearest'});
    }finally{
      working=false;get('body').inert=false;get('close').disabled=false;
      if(dialog.open&&previous?.isConnected)previous.focus({preventScroll:true});
    }
  }
  function config(){
    const {choices,scope,dispatch,storage}=catalog;
    for(const [i] of actors.entries()){
      const select=get('voice="'+(i?'b':'a')+'"'),prior=select.value;
      select.replaceChildren(...choices.map(v=>new Option(v.label,v.id)));
      if(choices.some(v=>v.id===prior))select.value=prior;
      else select.selectedIndex=choices.length?Math.min(i,choices.length-1):-1;
    }
    refreshCasting();
    const auto=scope?.mode==='yolo';
    const why=!storage?'Enable local voice and Library storage.':!choices.length?'Set up Kokoro or eSpeak NG on the Studio host.':
      !scope?'Allow local voice rendering in this project first.':'';
    get('rights').textContent=why||('Only the selected words and voice settings go to the local recorder. '+
      (auto?'Automatic mode queues the lines now.':'Approve the mission before recording.')+
      (dispatch?'':' Dispatch is paused on this host.'));
    get('run').textContent=auto?'Queue local reading':'Prepare local reading';
    get('run').disabled=!!why;
  }
  const selected=()=>draft?.filter(row=>row.box.checked).map(row=>row.line)??[];
  function layout(){
    const {plan,frame}=state();
    return arrangeReading(plan,actors.length===2,selected(),{gap:+get('gap').value,
      start:get('start').value==='now'?frame:0,camera:get('camera').value,replace:get('replace').checked});
  }
  function estimate(){
    const note=get('fit'),place=get('use');
    place.disabled=true;
    for(const item of draft??[])item.span.textContent='';
    if(!reading||reading.stale)return;
    try{
      const {frame,duration,placements,plan}=layout();
      for(const {line,at,frames} of placements){
        draft.find(row=>row.line===line).span.textContent='Frames '+(at+1)+'–'+(at+frames);
      }
      const size=plan.shots.length;
      const change=get('camera').value==='speakers'?' New cuts replace the camera list, including lens moves and shot looks.':
        duration>state().clock.frames?' The final shot and any camera move will be stretched.':'';
      note.textContent='Last line ends at frame '+frame+' of '+duration+' · '+size+(size===1?' shot.':' shots.')+change;
      place.disabled=!catalog.storage;
    }catch(err){note.textContent=err.message;}
  }
  for(const k of ['start','camera','gap','replace'])get(k).onchange=estimate;
  function display(prior){
    tracks.replaceChildren();draft=[];
    get('existing').hidden=!state().plan.sound;
    get('replace').checked=false;
    mission.hidden=get('history').hidden=!active;
    get('new').open=!active||editor.pending();
    if(!active){
      status.textContent='Read a scene with the voices installed on this Studio.';
      return;
    }
    mission.href=base+'/missions/'+active;
    for(const line of reading.readings){
      const item=node('section'),box=node('input'),span=node('small'),who=node('strong',line.who+' · '+line.voice);
      const words=node('p',line.line),head=node('label');
      words.dir='auto';item.className='tr-track';item.dataset.trTrack=line.key;
      box.type='checkbox';box.disabled=!line.job||!!reading.stale||line.ms>24000;
      box.checked=!box.disabled&&(prior.get(line.job)??!prior.size);
      box.onchange=estimate;head.className='fs-table-check';head.append(box,who);
      item.append(head,words);
      if(line.job){
        const audio=node('audio');
        audio.controls=true;audio.preload='metadata';audio.src=base+'/content/voice/'+encodeURIComponent(line.job)+'/preview';
        audio.setAttribute('aria-label','Play '+line.key.toUpperCase());
        audio.onplay=()=>{for(const other of tracks.querySelectorAll('audio'))if(audio!==other)other.pause();};
        const duration=node('small',(line.ms/1000).toFixed(2)+' s · '+line.pace+(line.ms>24000?' · Over 24 seconds':''));
        item.append(audio,duration,span);
      }else item.append(node('small',line.state));
      tracks.append(item);draft.push({line,box,span});
    }
    const n=reading.readings.filter(line=>line.job).length;
    get('arrange').hidden=!n||reading.stale;
    status.textContent=reading.stale?'An earlier screenplay choice. Listen here and use the current board for a new performance.':
      n+' of '+draft.length+' ready. '+(n===draft.length?'Listen and select the lines to use.':
        reading.state==='draft'?'Review and approve the mission, then refresh here.':'Check the mission and refresh for more lines.');
    estimate();
  }
  async function load(id){
    catalog=await call('list');
    config();
    const current=id===undefined?catalog.recent[0]?.id:id;
    const prior=current===reading?.id?new Map((draft??[]).filter(r=>r.line.job).map(r=>[r.line.job,r.box.checked])):new Map();
    reading=current?await call(current):null;
    active=current;
    recent.replaceChildren(new Option('New reading',''),...catalog.recent.map(item=>
      new Option(item.title+' · '+item.opening.slice(0,46).toWellFormed()+' · '+item.id.slice(0,6),item.id)));
    if(active&&!catalog.recent.some(v=>v.id===active))recent.add(new Option('Earlier reading · '+active.slice(0,6),active));
    recent.value=active??'';
    display(prior);
  }
  async function open(id){
    const {busy,partner,lead}=state();
    if(busy||dialog.open)return;
    pause();tab('voices');dialog.showModal();dialog.scrollTop=0;
    const changed=lead.id!==setup.lead.id||partner?.id!==setup.partner?.id;
    get('body').hidden=changed;
    if(changed){status.textContent='Save the new cast first. The table read follows a saved performance.';return;}
    await run('Opening the table read…',()=>load(id));
  }
  el('table-open').onclick=()=>open(active);
  recent.onchange=()=>run('Opening the reading…',()=>load(recent.value));
  get('refresh').onclick=()=>run('Checking for takes…',()=>load(active||undefined));
  get('run').onclick=async()=>{
    get('error').textContent='';
    let data;
    try{data={...editor.read(),scopeId:catalog.scope.id};}
    catch(error){get('error').textContent=error.message;return;}
    const key=JSON.stringify(data);
    if(token?.key!==key)token={key,id:crypto.randomUUID()};
    await run('Preparing a private reading…',async()=>{
      const {id}=await call('new',{...data,requestId:token.id});
      editor.sent();token=null;
      active=id;await load(id);dialog.scrollTop=0;
    });
  };
  get('use').onclick=async()=>{
    if(editor.pending()){
      status.textContent='Submit the new reading or clear the unsent lines before placing these takes.';
      status.scrollIntoView({block:'nearest'});return;
    }
    let start;
    await run('Keeping the selected recordings…',async()=>{
      const edit=layout(),pins=new Map();
      for(const {line} of edit.placements){
        const {key,job}=line;
        status.textContent='Pinning '+(pins.size+1)+' of '+edit.placements.length+'…';
        const pin=await call('keep',{id:active,key,job,line:line.line});
        pins.set(key,pin);
        const menu=el('line');
        if(![...menu.options].some(row=>row.value===pin.version))menu.add(new Option(pin.label,pin.version));
      }
      const next=placeReading(edit,actors.length===2,pins);
      const frame=edit.placements[0].at;
      change(item=>{item.plan=next;item.frame=frame;});
      if(JSON.stringify(state().plan)!==JSON.stringify(next))throw Error('The takes are in the Library. Finish the camera comparison and try again.');
      start=edit.placements[0].slot;
    });
    if(start){
      finish();
      el('speaker="'+start[0]+'"').click();
      if(el('performances').value!==start){
        el('performances').value=start;
        el('performances').dispatchEvent(new Event('change'));
      }
      el('performances').focus();
    }
  };
  return {pending:()=>working||editor.pending(),entry:()=>{
    const target=/^#read-lines-([a-f0-9-]{36})$/u.exec(location.hash);
    if(target)return open(target[1]);
  }};
}
