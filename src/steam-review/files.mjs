const MiB=1024*1024;
const hex=bytes=>[...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');

// Browser-selected folders are read locally, never posted. Compare only
// regular files. Browsers can omit hidden paths and may resolve links.
export async function inspectFolder(expected,selection,stillCurrent=()=>true){
  if(!expected.length||!selection.length)throw Error('Choose the reviewed demo folder.');
  if(selection.length>25000)throw Error('Select one demo with up to 25,000 files.');
  const found=new Map();
  let root;
  for(const file of selection){
    const [folder,...pieces]=file.webkitRelativePath.split('/');
    const path=pieces.join('/');
    root??=folder;
    if(!root||root!==folder||!path||found.has(path)||pieces.some(s=>!s||s==='..'||s==='.'))
      throw Error('Choose a single folder with unique relative paths.');
    found.set(path,file);
  }
  const report={checked:0,missing:[],different:[],unknown:[],extra:[]};
  let remaining=256*MiB;
  for(const entry of expected){
    if(!stillCurrent())return null;
    const {path,bytes,sha256}=entry;
    const file=found.get(path);
    if(!file){report.missing.push(path);continue;}
    found.delete(path);
    if(entry.symbolicLink!==undefined){report.unknown.push(path);continue;}
    if(file.size!==bytes){report.different.push(path);continue;}
    if(!globalThis.crypto?.subtle||file.size>Math.min(remaining,64*MiB)){
      report.unknown.push(path);continue;
    }
    remaining-=file.size;
    try{
      const hash=hex(await globalThis.crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
      if(hash!==sha256)report.different.push(path);
      else report.checked++;
    }catch{report.unknown.push(path);}
  }
  report.extra=[...found.keys()];
  return report;
}

export function folderCheck(section,expected){
  let job=0;
  const status=section.querySelector('[data-audit-result]');
  const input=section.querySelector('[data-folder]');
  input.onchange=async()=>{
    const token=++job;
    status.textContent='Checking local files…';
    try{
      const result=await inspectFolder(expected,[...input.files],()=>job===token);
      if(job!==token||!result)return;
      const detail=['extra','missing','different','unknown'].map(k=>{
        const names=result[k];
        return names.length?k+' ('+names.length+')\n'+names.slice(0,24).join('\n')+(names.length>24?'\n…':''):'';
      });
      status.textContent=[result.checked+' of '+expected.length+' reviewed file hashes match.',...detail,
        'Only files the browser supplied were checked. Unknown includes links, files above 64 MiB, reading errors and the 256 MiB total limit. Check packed assets separately.'].filter(Boolean).join('\n\n');
    }catch(error){if(job===token)status.textContent=error.message;}
    finally{if(job===token)input.value='';}
  };
}
