import {sheets,verify} from './sheets.mjs';

const format='GameBrain Motion';
const maxSize=4096;

export function motionFile(key,values){
  const {settings}=verify(key,values);
  return new Blob([JSON.stringify({format,edition:1,key,settings},null,2)+'\n'],{type:'application/json'});
}

// Settings are a short, closed vocabulary. Never load project or crew
// metadata, links, generated output or executable content from a file.
export async function readMotion(file,expected){
  if(!file.size||file.size>maxSize)throw new Error('Choose a .gbmotion file up to 4 KB.');
  let data;
  try{
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    data=JSON.parse(text);
  }catch{throw new Error('Choose an intact .gbmotion file.');}
  if(data?.format!==format||data.edition!==1||Object.keys(data).length!==4||
    typeof data.key!=='string'||!Object.hasOwn(sheets,data.key))throw new Error('Choose a GameBrain motion file from this edition.');
  const {settings}=verify(data.key,data.settings);
  if(data.key!==expected)throw new Error('This file belongs to “'+sheets[data.key].title+'”. Open that sheet to continue.');
  return settings;
}

export function connectFiles({get,input,download,key,current,pause,apply}){
  const open=get('load'),file=get('file'),write=get('motion'),panel=get('compare');
  const message=get('file-status'),list=get('changes'),confirm=get('apply');
  let pending=null,version=0;
  const describe=(f,value)=>f.options?f.options[value]:String(value);
  function dismiss(){
    ++version;
    pending=null;
    panel.hidden=true;
    message.textContent='';
    list.replaceChildren();
  }
  function changed(){
    write.disabled=!current();
    dismiss();
  }
  write.onclick=()=>{
    if(!current())return;
    download(motionFile(key,current().settings),key+'.gbmotion');
    message.textContent='Settings prepared. Keep the file to resume in the same sheet.';
  };
  open.onclick=()=>{pause();file.click();};
  file.onchange=async()=>{
    const source=file.files?.[0];
    file.value='';
    if(!source)return;
    dismiss();
    const id=version;
    try{
      const next=await readMotion(source,key);
      if(id!==version||get('shell').disabled)return;
      for(const f of sheets[key].fields){
        const before=input(f.name).value;
        if(before===String(next[f.name]))continue;
        const row=document.createElement('li');
        const was=describe(f,before)||'blank',now=describe(f,next[f.name]);
        row.textContent=f.label+' · '+was+' → '+now;
        row.dir='auto';
        list.append(row);
      }
      if(!list.childElementCount){
        message.textContent='This sheet already matches the file.';
        return;
      }
      pending=next;
      panel.hidden=false;
      confirm.focus();
    }catch(error){
      if(id===version)message.textContent=error.message;
    }
  };
  get('cancel').onclick=()=>{dismiss();open.focus();};
  confirm.onclick=()=>{
    if(!pending)return;
    apply(pending);
    message.textContent='Settings loaded into this draft.';
    open.focus();
  };
  return changed;
}
