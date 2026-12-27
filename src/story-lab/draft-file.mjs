import {momentDraft,earlierDraft,continuityFields} from './sketch.mjs';

export const draftLimit=32768;
const signature='gamebrain.first-rehearsal';
export function draftText(input){
  const scene=momentDraft(input);
  // Keep earlier readers usable whenever no custom cut is needed.
  const version=scene.openingCut?3:continuityFields.some(key=>scene[key])?2:1;
  if(version===1)for(const key of continuityFields)delete scene[key];
  return JSON.stringify({type:signature,version,scene},null,2)+'\n';
}
export function readDraft(raw){
  const error=new Error('Choose a GameBrain draft file saved by this desk.');
  if(typeof raw!=='string'||raw.length>draftLimit||new TextEncoder().encode(raw).length>draftLimit)throw error;
  let record;
  try{record=JSON.parse(raw)}catch{throw error}
  if(!record||record.type!==signature||![1,2,3].includes(record.version)||Object.keys(record).length!==3)throw error;
  if(!record.scene||Object.hasOwn(record.scene,'openingCut')!==(record.version===3)||
      record.version===3&&!record.scene.openingCut)throw error;
  return momentDraft(record.version===1?earlierDraft(record.scene):record.scene);
}

export function downloadDraft(input,name){
  const file=new Blob([draftText(input)],{type:'application/json'});
  const url=URL.createObjectURL(file);
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}

// Draft data has no identifiers, paths, scripts to run or approvals.
// A transfer only fills inputs. The Studio still validates an explicit save.
export function draftFiles(root,{read,replace,dirty,lock}){
  const pick=root.querySelector('[data-import]'),status=root.querySelector('[data-file-note]');
  const save=root.querySelector('[data-export]');
  const saved=root.querySelector('[data-export-note]');
  save.onclick=()=>{
    try{
      downloadDraft(read(),'gamebrain-scene.json');
      saved.textContent='Check Downloads for gamebrain-scene.json. Keep the file private.';
    }catch(error){saved.textContent=error.message}
  };
  pick.onchange=async()=>{
    const file=pick.files[0];
    pick.value='';
    if(!file)return;
    saved.textContent='';
    if(file.size>draftLimit){status.textContent='Choose a smaller draft file, up to 32 KB.';return}
    const before=JSON.stringify(read());
    lock(true);
    try{
      const bytes=await file.arrayBuffer();
      let text;
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
      catch{throw new Error('Choose a UTF-8 draft file.')}
      const input=readDraft(text);
      if(before!==JSON.stringify(read())||dirty()&&!confirm('Replace the current lines with this draft?')){
        status.textContent='Your current lines were kept.';
        return;
      }
      replace(input);
      status.textContent='Loaded into the editor. Review each line before saving.';
    }catch(error){status.textContent=error.message+' Your lines are still here.'}
    finally{lock(false)}
  };
  save.disabled=false;
  pick.disabled=false;
}
