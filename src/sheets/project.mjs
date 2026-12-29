import {prepare} from '../light-table/pictures.mjs';
import {picture} from './paper.mjs';
import {encodeDesign,layers} from './packet.mjs';
import {requestId} from '../studio-request.mjs';

export async function save(root,id,parent,form){
  const pictures=[],views=[];
  for(const {image,ink,...fields} of form.lanes){
    views.push({...fields,image:!!image,ink:!!ink});
    for(const layer of [image,ink])if(layer)pictures.push(await picture(layer));
  }
  const {name,workflow,mission,look,study,mode,lines}=form;
  const body=encodeDesign({id,parent,name,workflow,mission,look,study,mode,lines,views},pictures);
  const result=await fetch(root+'/save',{method:'POST',redirect:'error',headers:{
    'content-type':'application/octet-stream',accept:'application/json'},body});
  const receipt=await result.json().catch(()=>null);
  if(!result.ok)throw new Error(receipt?.error||'Save interrupted. Check the Studio connection and retry.');
  if(receipt?.id!==id||receipt.parent!==parent||receipt.name!==name||
    !Number.isInteger(receipt.number)||!Number.isInteger(receipt.edition))
    throw new Error('Could not confirm the new version. Try saving again.');
  return receipt;
}

async function read(root,record){
  const response=await fetch(root+'/'+record.id+'/source',{redirect:'error',cache:'no-store'});
  if(!response.ok||response.headers.get('content-type')!=='application/octet-stream')
    throw new Error('Check the project Library and open this version again.');
  const order=record.settings.views.flatMap(row=>['image','ink'].filter(k=>row[k]));
  const parts=await layers(await response.blob(),order);
  const rows=[];let index=0;
  for(const view of record.settings.views){
    const row={...view};
    for(const key of ['image','ink']){
      if(view[key]){
        const next=parts[index++];
        row[key]=(await prepare(next.png,next)).canvas;
      }else row[key]=null;
    }
    rows.push(row);
  }
  return rows;
}

export function versions({root,archive,find,attempt,restore,capture,mark}){
  let previous=archive.saved,pending=null,before=archive.recent.before;
  const select=find('versions'),saveButton=find('save');
  const options=archive.recent.rows.slice();
  if(previous&&!options.some(v=>v.id===previous.id))options.unshift(previous);
  function history(){
    const seen=new Set();
    select.replaceChildren(new Option('New sheet',''));
    for(const {id,name,number,edition} of options){
      if(seen.has(id))continue;
      seen.add(id);select.add(new Option('#'+number+' · '+name+' · v'+edition,id));
    }
    select.value=previous?.id??'';
    find('library-row').hidden=!seen.size;
    find('more').hidden=!before;
    select.onchange();
  }
  select.onchange=()=>{
    const href=root+(select.value?'/'+select.value:'');
    find('browse').href=href;
    find('browse').textContent=select.value?'Open':'Start';
  };
  find('more').onclick=()=>attempt(async()=>{
    const result=await fetch(root+'?before='+before,{redirect:'error',cache:'no-store'});
    if(!result.ok)throw new Error('Could not open more sheet versions. Check the connection.');
    const page=await result.json();
    before=page.before;options.push(...page.rows);
    history();
    if(page.rows.length){select.value=page.rows[0].id;select.onchange();}
    mark('Earlier versions added to the list. Choose one to open.');
  });
  function status(message,issue=false){
    find('state').textContent=message;
    find('state').classList.toggle('ds-error',issue);
  }
  function version(){
    return previous?'Sheet #'+previous.number+' · v'+previous.edition:'New sheet';
  }
  function changed(){
    pending=null;
    if(saveButton){saveButton.disabled=false;status(version()+' · Unsaved');}
  }
  if(saveButton)saveButton.onclick=()=>attempt(async()=>{
    try{
      const data=capture();
      if(!data.name){find('title').placeholder='Name this sheet first';throw new Error('Enter a sheet name to save.');}
      pending??=requestId();
      status('Saving drawings…');
      const record=await save(root,pending,previous?.id??null,data);
      options.unshift(record);previous=record;pending=null;
      saveButton.disabled=true;history();
      window.history.replaceState(null,'',root+'/'+record.id);
      mark('Saved '+version()+'. The pictures and ink can be edited separately.',true);
      status(version()+' · Saved');
    }catch(error){
      status(error.message||'Could not save. Try again.',true);
      throw error;
    }
  });
  async function start(){
    history();
    if(!previous)return true;
    try{
      status('Opening '+version()+'…');
      restore(previous,await read(root,previous));
      status(version()+' · Saved');
      mark('Opened '+version()+'. Saving adds a version. Earlier drawings stay available.');
      return true;
    }catch{
      status('Your version is still on file. Check the Library, then reload this page to open it.',true);
      find('recovery').hidden=false;
      return false;
    }
  }
  return {start,changed};
}
