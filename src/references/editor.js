import {directions} from './rules.js';
import {shotMentions} from './mentions.js';
import { roles,recipes,compatible,canReplace,reviewPlan,maxRows } from './plan.mjs';

const find=selector=>document.querySelector(selector);
const form=find('[data-ref-editor]'),field=name=>form.elements.namedItem(name);
const endpoint=form.getAttribute('action');
const config=JSON.parse(form.dataset.refEditor);
const {rows,choices}=config;
const pins=new Map(config.pins.map(f=>[f.id,f]));
const picker=find('.sr-picker'),filter=find('[data-ref-filter]'),strip=find('[data-ref-strip]');
const active=()=>rows[index],camera=()=>choices.find(m=>m.id===field('move').value);
let index=config.focus??0,removed,busy=false,changed=false,baseline;
const status=message=>find('[data-ref-status]').textContent=message;
const blank=role=>({role,version:'',cue:'',start:null,end:null,proxy:false});
function assignFile(row,version){
  if(row.version===version)return;
  delete row.entry;delete row.code;delete row.revision;delete row.via;
  row.version=version;
  delete row.credit;
  delete row.rights;
}
function node(tag,text) {
  const el=document.createElement(tag);
  if(text!==undefined)el.textContent=text;
  return el;
}
const showMentions=shotMentions(form,config,rows,pins,{add:addAsset,focus:row=>{
  index=rows.indexOf(row);
  paint();
  field('cue').focus();
}});
const chosenRules=directions(form,config.linked,summary);
function payload(){
  return {id:config.id,rules:chosenRules(),parent:config.parent,anchor:config.anchor,rows,
    ...Object.fromEntries(['title','action','method','move','keep','avoid','shape'].map(k=>[k,field(k).value])),
    frames:field('frames').valueAsNumber,fps:Number(field('fps').value)};
}
function changes(){
  if(!baseline)return;
  changed=baseline!==JSON.stringify(payload());
  const saved=find('[data-saved-actions]');
  if(saved){
    saved.hidden=changed;
    find('[data-unsaved]').hidden=!changed;
  }
  status(changed?'Unsaved edits':'');
}
function preview(file,play=false){
  if(!file)return node('span','＋');
  if(file.kind==='image'||play&&['audio','video'].includes(file.kind)){
    const media=node(file.kind==='image'?'img':file.kind);
    if(file.kind==='image'){media.loading='lazy';media.alt=file.title}
    else{media.controls=true;media.playsInline=true;media.preload='metadata';media.setAttribute('aria-label',file.title)}
    media.src='/studio/library/assets/'+file.asset+'/versions/'+file.id+'/preview';
    return media;
  }
  return node('span',file.extension.toUpperCase());
}
function actionButton(){
  const button=node('button');
  button.type='button';
  return button;
}
function summary(){
  const motion=camera(),view=reviewPlan(payload(),pins,motion);
  const f=Number(field('fps').value),n=field('frames').valueAsNumber;
  find('[data-duration]').textContent=n>0?`${(n/f).toFixed(2)} s · frames 0–${n-1}`+(motion?' · from camera':''):'Choose a duration.';
  const hint=!rows.length?'':view.issues.length?view.issues[0]:'Save to check directions, rights and credits.';
  find('[data-hints]').textContent=hint;
  find('[data-add]').disabled=rows.length>=maxRows;
  find('[data-undo]').hidden=!removed||rows.length>=maxRows;
  changes();
  showAsset();
  showMentions();
  return view;
}
function paint(){
  const motion=camera();
  for(const k of ['fps','frames','shape']){
    if(motion)field(k).value=motion[k];
    field(k).disabled=!!motion;
  }
  const view=summary();
  strip.replaceChildren(...view.items.map(({file,role,tag},i)=>{
    const button=actionButton();
    const label=(rows[i].code?rows[i].code+' · ':'')+roles[role][0];
    button.append(preview(file),node('strong',label),node('small',tag||'Add file'));
    button.setAttribute('aria-label',(i+1)+' · '+label+(file?' · '+file.title:''));
    button.setAttribute('aria-pressed',String(i===index));
    button.dataset.order=String(i+1).padStart(2,'0');
    button.onclick=()=>{index=i;paint();strip.children[i].focus({preventScroll:true})};
    return button;
  }));
  const row=active();
  find('[data-empty]').hidden=!!row;
  find('[data-slot]').hidden=!row;
  strip.hidden=!row;
  if(!row){find('[data-sample]').replaceChildren();return}
  const selected=strip.children[index];
  strip.scrollLeft+=selected.getBoundingClientRect().left-strip.getBoundingClientRect().left-(strip.clientWidth-selected.offsetWidth)/2;
  const {file,tag}=view.items[index];
  const label=roles[row.role];
  find('[data-position]').textContent=(row.entry?row.code+' v'+row.revision+' · ':'')+`${index+1} of ${rows.length}`+(tag?' · '+tag:'');
  find('[data-row=up]').disabled=index===0;
  find('[data-row=down]').disabled=index===rows.length-1;
  for(const k of ['role','cue','start','end'])field(k).value=row[k]??'';
  field('cue').placeholder=label[2];
  field('proxy').checked=!!row.proxy;
  find('[data-timed]').open=row.start!=null||row.end!=null;
  const replace=motion&&motion.actor!=='none'&&canReplace(row.role);
  find('[data-replaces]').hidden=!replace&&!row.proxy;
  find('[data-replaces] span').textContent=replace?'Replaces the '+motion.actor+' stand-in':'Replaces a stand-in · choose a path or uncheck';
  find('[data-sample]').replaceChildren(file?preview(file,true):node('span',row.version?'Pin missing':label[1].join(' or ')));
  find('[data-pick-file]').textContent=file?'Change file':'Choose file';
  find('[data-unlink]').hidden=!row.version;
  for(const [name,key] of [['credit','credit'],['rightsNote','rights']]){
    field(name).closest('label').hidden=!file||!!file[key];
    field(name).value=row[key]??'';
  }
  find('[data-credit]').textContent=file?[file.title,file.label,file.credit||'No credit',file.rights||'No usage rights'].join(' · '):
    'Choose a project pin. An empty slot can be saved for later.';
}
const register=find('[data-reg-picker]'),insert=find('[data-reg-add]'),hint=find('[data-reg-hint]');
for(const item of config.register){
  const option=new Option(item.code+' · '+item.name+' / '+item.state+' · v'+item.revision+
    (!item.file?' · Planned':!pins.has(item.file)?' · Pin missing':''),item.id);
  register.add(option);
}
function showAsset(){
  const item=config.register.find(r=>r.id===register.value);
  const why=rows.length>=maxRows?'The set is full.':
    !item?config.register.length?'':'Plan a character, costume, prop or place once to reuse it here.':
    !item.file?'This asset is planned. Add a file in the register first.':
    !pins.has(item.file)?'Pin this version in the Library and refresh the editor.':
    rows.some(r=>r.version===item.file)?'Already in this shot. Edit that reference instead.':'';
  insert.disabled=!item||!!why;
  hint.textContent=why||item?.cue||'';
}
register.onchange=showAsset;
insert.onclick=()=>{
  const item=config.register.find(r=>r.id===register.value);
  if(item&&!insert.disabled)addAsset(item);
};
function addAsset(item,via){
  if(!pins.has(item.file)||rows.length>=maxRows||rows.some(row=>row.version===item.file))return;
  index=rows.length;
  rows.push({...blank(item.role),entry:item.id,version:item.file,code:item.code,revision:item.revision,cue:item.cue,...(via?{via}:{})});
  register.value='';
  paint();
  field('cue').focus();
}
function add(types){
  index=rows.length;
  rows.push(...types.map(blank));
  paint();
  field('role').focus();
}
find('[data-add]').onclick=()=>{if(rows.length<maxRows)add(['identity'])};
for(const button of form.querySelectorAll('[data-recipe]'))button.onclick=()=>add(recipes[button.dataset.recipe][1]);
for(const b of form.querySelectorAll('[data-row]'))b.onclick=()=>{
  const action=b.dataset.row;
  const [part]=rows.splice(index,1);
  if(action==='remove'){
    removed={index,part};
    index=Math.max(0,Math.min(index,rows.length-1));
  }else{
    index+=action==='up'?-1:1;
    rows.splice(index,0,part);
  }
  paint();
  if(b.disabled||!rows.length)(strip.children[index]||find('[data-add]')).focus();
};
find('[data-undo]').onclick=()=>{
  index=Math.min(removed.index,rows.length);
  rows.splice(index,0,removed.part);
  removed=null;
  paint();
  strip.children[index].focus();
};
field('move').onchange=()=>{
  const motion=camera();
  if(!motion||motion.actor==='none')for(const row of rows)row.proxy=false;
  paint();
};
field('role').onchange=()=>{
  const row=active();
  if(row.role!==field('role').value){
    delete row.entry;delete row.code;delete row.revision;delete row.via;
  }
  row.role=field('role').value;
  if(!canReplace(row.role))row.proxy=false;
  const pin=pins.get(row.version);
  const clear=pin&&!compatible(row.role,pin);
  if(clear)assignFile(row,'');
  paint();
  if(clear)status('That role needs another file type. Choose a replacement.');
};
field('proxy').onchange=()=>{
  rows.forEach((row,i)=>row.proxy=i===index&&field('proxy').checked);
  summary();
};
form.addEventListener('input',event=>{
  const {name,value,valueAsNumber}=event.target;
  if(name==='cue')active().cue=value;
  if(name==='credit')active().credit=value;
  if(name==='rightsNote')active().rights=value;
  if(name==='start'||name==='end')active()[name]=value===''?null:valueAsNumber;
  summary();
});
find('[data-unlink]').onclick=()=>{assignFile(active(),'');paint();find('[data-pick-file]').focus()};

function showFiles(){
  const selected=active();
  const search=filter.value.trim().toLowerCase();
  const list=[...pins.values()].filter(f=>compatible(selected.role,f)&&
    [f.title,f.label,f.kind,f.credit,f.extension].join(' ').toLowerCase().includes(search));
  find('[data-pick-list]').replaceChildren(...list.slice(0,80).map(file=>{
    const button=actionButton();
    button.dataset.pick=file.id;
    const inUse=rows.findIndex(r=>r.version===file.id);
    button.disabled=inUse>=0&&inUse!==index;
    const detail=node('div');
    detail.append(node('strong',file.title),node('small',file.label+(inUse>=0?' · File '+(inUse+1):'')),
      node('small',file.rights||'Rights not recorded'));
    button.append(preview(file),detail);
    button.onclick=()=>{assignFile(selected,file.id);picker.close();paint();find('[data-pick-file]').focus()};
    return button;
  }));
  const note=list.length>80?'Showing 80 of '+list.length+'. Narrow your search.':list.length?list.length+' matching.':
    'No matching '+roles[selected.role][1].join(' or ')+' pins. Pin a file in the Library, then refresh here.';
  find('[data-pick-hint]').textContent=note;
}
find('[data-pick-file]').onclick=()=>{
  filter.value='';
  find('#sr-choice').textContent='Choose · '+roles[active().role][0];
  showFiles();picker.showModal();filter.focus();
};
find('[data-reload-pins]').onclick=async({currentTarget:button})=>{
  button.disabled=true;
  try{
    const response=await fetch(endpoint+'?pins=1',{redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error();
    const files=await response.json();
    pins.clear();for(const f of files)pins.set(f.id,f);
    showMentions(true);
    paint();if(picker.open)showFiles();
  }catch{find('[data-pick-hint]').textContent='Could not refresh. Check your connection and try again.'}
  finally{button.disabled=false}
};
filter.oninput=showFiles;
find('[data-close-picker]').onclick=()=>picker.close();
function edit(){
  const work=find('#ref-work');
  work.open=true;
  field('title').focus({preventScroll:true});
  work.scrollIntoView({block:'start'});
}
for(const el of document.querySelectorAll('[data-edit-set],[data-fix-set]'))el.onclick=event=>{event.preventDefault();edit()};
const copy=find('[data-copy-direction]');
if(copy)copy.onclick=async()=>{
  const source=find('[data-direction]'),output=find('[data-copy-status]');
  try{await navigator.clipboard.writeText(source.textContent);output.textContent='Copied direction.'}
  catch{const range=document.createRange();range.selectNodeContents(source);getSelection().removeAllRanges();getSelection().addRange(range);
    output.textContent='Selected the text. Use Copy on this device.'}
};
form.onsubmit=async event=>{
  event.preventDefault();
  if(busy)return;
  const body=new URLSearchParams({data:JSON.stringify(payload())});
  busy=true;
  form.inert=true;
  status('Saving…');
  try{
    const r=await fetch(endpoint,{method:'POST',headers:{Accept:'application/json'},body,redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!r.ok){
      const message=r.headers.get('Content-Type')?.includes('application/json')?(await r.json()).error:
        new DOMParser().parseFromString(await r.text(),'text/html').querySelector('[role=alert]')?.textContent;
      status(message||'Check the fields and try again.');
      return;
    }
    const {id}=await r.json();
    if(id!==config.id)throw new Error();
    changed=false;
    location.assign(endpoint+'/'+id+'#review');
  }catch{status('Check your connection and try saving again. Your edits are still here.')}
  finally{busy=false;form.inert=false}
};
addEventListener('beforeunload',event=>{if(changed){event.preventDefault();event.returnValue=true}});
form.hidden=false;
paint();
baseline=JSON.stringify(payload());
if(location.hash==='#sets')find('#sets').open=true;
if(location.hash.startsWith('#asset-')){
  register.value=location.hash.slice(7);
  showAsset();
  if(register.value)register.focus();
}
