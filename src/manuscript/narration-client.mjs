import {matchVoice} from '../match-voice.mjs';
import {arrangement} from './assemble-reading.mjs';
import {maxParts,readingSections,spanFor} from './reading-lines.mjs';

const root=document.querySelector('[data-read-aloud]');
const spec=JSON.parse(root.dataset.readAloud);
root.removeAttribute('data-read-aloud');
const get=id=>root.querySelector('[data-na-'+id+']');
const {body,base,scope,choices}=spec;
const note=get('note'),start=get('start'),menu=get('history');
const add=get('add'),audio=get('audio'),monitor=get('monitor');
const count=n=>n+(n===1?' line':' lines');
const node=(tag,label='')=>{const el=document.createElement(tag);el.textContent=label;return el;};
const source=(from,to)=>base+'#words-'+from+'-'+to;
const encode=(from,to)=>'#words-'+from+'-'+to;
const selection=/^#words-(\d{1,5})-(\d{1,5})$/u.exec(location.hash);
const target=/^#reading\/([0-9a-f-]{36})$/u.exec(location.hash);
let busy=false,parts=[],page=0,reading,current=-1,requestId,previous;
let sections=[],custom;
const lines=()=>sections[page];
const refreshCasting=add&&matchVoice(get('parts'),spec.root,()=>parts.map((part,i)=>({
  label:(i+1)+' · '+(part.name.trim()||'Voice '+(i+1)),
  voice:root.querySelector('[data-part="'+i+'"]'),pace:root.querySelector('[data-tempo="'+i+'"]')
})));

function message(text,focus=false){
  note.textContent=text;
  if(focus&&text)note.focus();
}
async function ask(id,body){
  const res=await fetch(base+'/listen'+(id?'?reading='+encodeURIComponent(id):''),{
    redirect:'error',headers:{accept:'application/json'},
    ...(body&&{method:'POST',body:new URLSearchParams({data:JSON.stringify(body)})})});
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Check your Studio connection and sign in again.');
  const result=await res.json();
  if(!res.ok)throw Error(result.error||'Try this reading again.');
  return result;
}

function buildScript(){
  const range=selection&&spanFor(body,Number(selection[1]),Number(selection[2]));
  if(selection&&!range)message('Return to the chapter and select whole characters.');
  custom=!!selection;
  sections=selection&&!range?[]:readingSections(body,...(range||[]));
  for(const section of sections)for(const row of section)row.part=0;
}
function assignMenu(row,number){
  const select=node('select');
  select.setAttribute('aria-label','Speaker for line '+number);
  select.onchange=()=>{row.part=select.selectedIndex;};
  return select;
}
function refreshNames(){
  if(!add||!lines())return;
  for(const [i,el] of [...get('lines').querySelectorAll('select')].entries()){
    el.replaceChildren(...parts.map((part,j)=>new Option(part.name.trim()||'Voice '+(j+1),String(j))));
    el.selectedIndex=lines()[i].part;
  }
}
function partEditor(focus){
  if(!add)return;
  const field=get('parts');field.replaceChildren();
  for(const [i,part] of parts.entries()){
    const panel=node('div'),title=node('div');
    panel.className='na-part';title.className='na-name';
    if(!i&&part.name==='Narrator')title.append(node('strong',part.name));
    else{
      const name=node('input');
      name.type='text';name.value=part.name;name.maxLength=40;name.dir='auto';
      name.setAttribute('aria-label','Name of voice '+(i+1));
      name.oninput=()=>{part.name=name.value;refreshNames();refreshCasting();};
      title.append(name);
      if(i){
        const remove=node('button','Remove');
        remove.type='button';
        remove.onclick=()=>{
          parts.splice(i,1);
          for(const section of sections)for(const row of section)if(row.part>=i)row.part=row.part===i?0:row.part-1;
          partEditor();refreshNames();add.focus();
        };
        title.append(remove);
      }
    }
    const who=node('label','Local voice'),pace=node('label','Pace');
    const list=node('select'),speed=node('select');
    list.dataset.part=i;speed.dataset.tempo=i;
    const providers=new Set(choices.map(p=>p.provider));
    for(const c of choices)list.add(new Option(c.name+(providers.size>1?' · '+c.provider:''),c.id));
    if(!choices.some(c=>c.id===part.id))list.add(new Option('Choose a replacement',''));
    list.value=part.id;list.onchange=()=>{part.id=list.value;};
    for(const name of ['measured','steady','urgent'])speed.add(new Option(name[0].toUpperCase()+name.slice(1),name));
    speed.value=part.pace;speed.onchange=()=>{part.pace=speed.value;};
    who.append(list);pace.append(speed);panel.append(title,who,pace);field.append(panel);
  }
  add.disabled=parts.length>=maxParts;
  refreshCasting();
  if(focus){const input=field.lastChild.querySelector('input');input.focus();input.select();}
}
function newPart(){
  const i=parts.length;
  if(i>=maxParts)return;
  const local=choices.filter(c=>c.id.startsWith('kokoro:'));
  const list=local.length?local:choices;
  parts.push({id:list[i%list.length].id,name:i?'Voice '+(i+1):'Narrator',pace:'steady'});
  partEditor(i>0);refreshNames();
}
function showScript(){
  const rows=lines(),script=get('lines');
  script.replaceChildren();
  get('whole').hidden=!custom;
  get('pages').hidden=sections.length<2;
  get('previous').disabled=!page;get('next').disabled=page>=sections.length-1;
  const title=sections.length>1?'Section '+(page+1)+' of '+sections.length:custom?'Selection':'Chapter';
  get('range').textContent=title;
  start.disabled=busy||!add||!rows;
  if(!rows)return;
  get('source').href=source(rows[0].start,rows.at(-1).end);
  start.textContent=(scope?.mode==='yolo'?'Record ':'Prepare ')+count(rows.length);
  for(const [i,row] of rows.entries()){
    const by=node('div'),li=node('li'),text=node('p',body.slice(row.start,row.end));
    by.className='na-by';text.className='na-text';text.dir='auto';
    by.append(node('span',String(i+1).padStart(2,'0')+(row.quote?' · Quote':'')));
    if(add)by.append(assignMenu(row,i+1));
    li.append(by,text);script.append(li);
  }
  refreshNames();
}
function turn(delta){
  if(!sections[page+delta])return;
  page+=delta;showScript();message('');
  get('range').scrollIntoView({block:'nearest'});
}

function send(){
  const used=[...new Set(lines().map(r=>r.part))].sort((a,b)=>a-b);
  const cast=used.map(i=>({...parts[i],name:parts[i].name.trim()}));
  if(cast.some(p=>!p.name||!choices.some(c=>c.id===p.id)))throw Error('Name each part and choose an available local voice.');
  return {scopeId:scope.id,parts:cast,lines:lines().map(r=>[r.start,r.end,used.indexOf(r.part)])};
}
function switchTab(listen,assemble=false){
  assembly?.unload();
  unload();message('');
  get('direct').setAttribute('aria-pressed',String(!listen&&!assemble));
  get('assemble').setAttribute('aria-pressed',String(assemble));
  get('arrange').hidden=!assemble;
  get('listen').setAttribute('aria-pressed',String(listen));
  get('desk').hidden=listen||assemble;
  get('studio').hidden=!listen;
}
async function run(work){
  if(busy)return;
  busy=true;root.setAttribute('aria-busy','true');
  for(const el of [start,get('direct'),get('listen'),get('refresh'),menu,get('assemble')])el.disabled=true;
  get('arrange').inert=get('desk').inert=true;
  try{await work();}
  catch(e){message(e.message,true);}
  finally{
    busy=false;get('arrange').inert=get('desk').inert=false;root.removeAttribute('aria-busy');
    for(const el of [get('direct'),get('listen'),get('refresh'),menu,get('assemble')])el.disabled=false;
    start.disabled=!add||!lines();
  }
}
function unload(){
  audio.pause();audio.removeAttribute('src');audio.load();current=-1;
}
async function select(i,play=false){
  if(!reading||get('studio').hidden||!reading.readings[i]?.job)return;
  const row=reading.readings[i],at=reading.lines[i];
  audio.pause();
  current=i;
  audio.src=spec.root+'/content/voice/'+row.job+'/preview';
  get('now').textContent=(i+1)+' / '+reading.readings.length+' · '+row.who;
  get('quote').textContent=row.line;
  get('source').href=source(at[0],at[1]);
  for(const [n,li] of [...get('takes').children].entries())li.setAttribute('aria-current',String(n===i));
  if(play){
    try{await audio.play();}
    catch{if(current===i)message('Use Play to hear this line or refresh the recording.');}
  }
}
audio.onended=()=>{
  if(get('follow').checked&&!document.hidden&&current>=0&&reading?.readings[current+1]?.job)void select(current+1,true);
};
get('play').onclick=()=>select(reading.readings.findIndex(r=>r.job),true);
function historyOption(id,text){
  if(![...menu.options].some(o=>o.value===id))menu.add(new Option(text,id),0);
  menu.value=id;
}
async function review(){
  const id=menu.value;
  unload();monitor.hidden=true;get('mission').hidden=true;
  get('progress').textContent='';
  reading=null;
  if(!id){message('No recordings yet. Direct a reading to begin.');return;}
  message('Opening the reading…');
  const data=await ask(id);
  reading=data;
  history.replaceState(null,'','#reading/'+id);
  const {readings:rows,lines:ranges}=data;
  get('source').href=source(ranges[0][0],ranges.at(-1)[1]);
  const done=rows.filter(r=>r.job),seconds=done.reduce((n,r)=>n+r.ms,0)/1000;
  message('');
  get('mission').href=spec.root+'/missions/'+id;get('mission').hidden=false;
  get('progress').textContent=done.length+' of '+rows.length+' recorded. '+
    (done.length===rows.length?seconds.toFixed(2)+' seconds of speech.':
      data.state==='draft'?'Open the mission for approval. Refresh here when it runs.':'Open the mission for progress, then refresh.');
  monitor.hidden=false;
  get('recast').hidden=!add;
  const save=get('file');
  if(save.dataset.reading!==id){
    save.reset();get('export').open=false;
  }
  save.dataset.reading=id;
  save.action=base+'/listen?download='+encodeURIComponent(id);
  save.elements.gap.closest('label').hidden=rows.length===1;
  get('export').hidden=done.length!==rows.length||!spec.canJoin;
  const list=get('takes');
  list.replaceChildren();
  for(const [i,row] of rows.entries()){
    const li=node('li'),by=node('div'),text=node('p',row.line);
    by.className='na-by';text.className='na-text';text.dir='auto';
    by.append(node('span',(i+1)+' · '+row.who+' · '+row.voice+' · '+row.pace));
    const button=node('button',row.job?'Play '+(row.ms/1000).toFixed(2)+' s':row.state);
    button.type='button';button.disabled=!row.job;
    button.setAttribute('aria-label',row.job?'Play line '+(i+1):'Line '+(i+1)+' · '+row.state);
    button.onclick=()=>select(i,true);
    by.append(button);li.append(by,text);list.append(li);
  }
  get('playback').hidden=!done.length;
  if(done.length)await select(rows.indexOf(done[0]));
}
function direct(){
  switchTab(false);
  history.replaceState(null,'',base+'/listen'+(custom&&lines()?encode(lines()[0].start,lines().at(-1).end):''));
  showScript();
}
get('recast').onclick=()=>{
  if(!add||!reading||busy)return;
  parts=reading.parts.map(p=>({...p}));
  sections=[reading.lines.map(([start,end,part])=>({start,end,part}))];page=0;custom=true;
  previous=null;
  partEditor();direct();message('Same lines and parts. Choose a new delivery and keep the earlier reading.',true);
};
start.onclick=()=>run(async()=>{
  const data=send(),stamp=JSON.stringify(data);
  if(stamp!==previous){previous=stamp;requestId=crypto.randomUUID();}
  message('Preparing the selected lines…');
  const {id}=await ask(null,{requestId,...data});
  historyOption(id,'New reading · '+count(data.lines.length));
  switchTab(true);await review();get('mission').focus();
});
if(add){add.onclick=newPart;newPart();}
get('next').onclick=()=>turn(1);get('previous').onclick=()=>turn(-1);
get('direct').onclick=direct;
get('listen').onclick=()=>run(async()=>{switchTab(true);await review();});
menu.onchange=get('refresh').onclick=()=>run(review);
window.addEventListener('pagehide',()=>audio.pause());
document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.pause();});
for(const [i,r] of spec.recent.entries())menu.add(new Option((i+1)+' · '+r.opening,r.id));
buildScript();
showScript();
let assembly;
get('assemble').onclick=()=>run(async()=>{
  assembly??=arrangement({get,spec,message,run,range:selection&&spanFor(body,Number(selection[1]),Number(selection[2])),
    direct(rows,take){
      const assignments=new Map(sections.flat().map(r=>[r.start+'-'+r.end,r.part]));
      let part=0;
      if(take){
        part=parts.findIndex(p=>p.id===take.part&&p.name===take.who&&p.pace===take.pace);
        if(part<0&&parts.length<maxParts&&choices.some(c=>c.id===take.part)){
          part=parts.length;parts.push({id:take.part,name:take.who,pace:take.pace});partEditor();
        }
      }
      sections=[rows.map(({start,end,quote})=>({start,end,quote,
        part:take?Math.max(0,part):assignments.get(start+'-'+end)??0}))];
      page=0;custom=true;previous=null;direct();
      message(part<0?'Choose a replacement voice before recording.':
        'Check the voices and record these lines. Return to Assemble to choose which takes to keep.',true);
    }});
  switchTab(false,true);
  await assembly.show();
});
if(target){
  historyOption(target[1],'Opened reading');
  switchTab(true);void run(review);
}
