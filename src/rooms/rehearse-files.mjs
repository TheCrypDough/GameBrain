import {buildInfo,graphProof} from './editor-checks.mjs';

const $=id=>document.getElementById(id);
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  n=>n.toString(16).padStart(2,'0')).join('');

async function local(file,max){
  if(!file.size||file.size>max)throw new Error('Choose a nonempty file within the size limit.');
  const bytes=await file.arrayBuffer();
  if(bytes.byteLength>max)throw new Error('This file grew. Check its size.');
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}
  catch{throw new Error('Use a plain UTF-8 export.');}
  if(text.includes('\0'))throw new Error('Use a plain text export.');
  return {text,hash:await digest(bytes)};
}

async function verify(files,expected){
  const names=Object.keys(expected);
  if(files.length!==names.length||new Set(files.map(f=>f.name)).size!==names.length||
     !files.every(f=>Object.hasOwn(expected,f.name)))
    throw new Error('Choose each of the '+names.length+' original files once.');
  let total=0;
  const differences=[];
  for(const item of files){
    total+=item.size;
    if(total>64*1024*1024)throw new Error('Choose the original group within 64 MiB.');
    if(await digest(await item.arrayBuffer())!==expected[item.name])differences.push(item.name);
  }
  return {count:names.length,match:!differences.length,differences};
}

export function inputs(result,study,hasReading,update){
  const {target,layers,maps}=study;
  const selected=new Map();
  let pending=0;
  function read(input,max,clear,accept,error,group=null){
    input.value='';
    input.addEventListener('change',async()=>{
      const files=Array.from(input.files);
      const epoch=(selected.get(input)??0)+1;
      selected.set(input,epoch);
      delete result.files[input.id];
      clear();
      if(!files.length){update();return;}
      pending++;
      update();
      try{
        const value=group?await verify(files,group):await local(files[0],max);
        if(selected.get(input)!==epoch)return;
        accept(value);
        if(!group)result.files[input.id]=value.hash;
      }catch(e){
        if(selected.get(input)===epoch)error(e);
      }finally{pending--;update();}
    });
  }
  function groupInput(id,expected){
    const field=$(id),output=$(id+'-result');
    read(field,null,()=>{
      result.extracted[id]=null;
      output.textContent=field.files.length?'Checking…':'Unchecked';
      output.parentElement.dataset.state='';
    },value=>{
      result.extracted[id]=value;
      output.parentElement.dataset.state=value.match?'ok':'bad';
      output.textContent=value.match?value.count+' files match this export.':'Differs · '+value.differences.join(', ');
    },e=>{
      output.parentElement.dataset.state='bad';
      output.textContent=e.message;
    },expected);
  }
  groupInput('layers',Object.fromEntries(Object.entries(layers).map(([key,hash])=>[key+'.usda',hash])));
  if(Object.keys(maps).length)groupInput('maps',maps);else $('textures').hidden=true;
  const build=$('build');
  // Never attach evidence gathered for unknown files to a newly selected
  // build. Require a fresh page to change it after making a comparison.
  read(build,4096,()=>{
    result.build=null;
    $('build-result').textContent=build.files.length?'Reading build file…':'Choose Build.version to label your test.';
  },v=>{
    if(Object.keys(result.files).length||result.camera||hasReading()||pending>1)
      throw new Error('Clear earlier readings before assigning a new build.');
    let fields;
    try{fields=JSON.parse(v.text.replace(/^\uFEFF/u,''));}
    catch{throw new Error('Check the Build.version JSON.');}
    const data=buildInfo(fields,target);
    result.build={...data,digest:v.hash};
    $('build-result').textContent=data.version+' · changelist '+data.changelist+' · '+data.channel+
      (data.match?' · version matches target. Verify the editor in About.':' · differs from this target. Keep this as a separate test.');
    $('build-file').hidden=true;$('reset').hidden=false;
  },error=>{
    $('build-result').textContent=error.message;$('reset').hidden=false;
  });
  $('reset').onclick=()=>{
    if(confirm('Clear this page’s local readings and start a new check?'))location.reload();
  };
  function picker(parent,id,label,max,apply){
    const row=document.createElement('div'),button=document.createElement('label'),input=document.createElement('input');
    const tip=document.createElement('span');
    row.className='file';button.className='pick';
    button.textContent=label;input.type='file';input.id=id;
    tip.textContent='No file';tip.setAttribute('role','status');
    button.append(input);row.append(button,tip);$(parent).append(row);
    read(input,max,()=>{
      row.dataset.state='';tip.textContent='Choose a file';apply(null);
    },value=>{
      apply(value);row.dataset.state='ok';tip.textContent='Loaded · '+value.hash.slice(0,8);
    },e=>{row.dataset.state='bad';tip.textContent=e.message;});
  }
  return {picker,reading:()=>pending>0};
}

export function graphs(result,picker){
  const parts=[null,null,null,null],out=$('graph-result');
  const labels=['1 · Original','2 · Edited','3 · Reopened','4 · Restored'];
  for(let i=0;i<4;i++)picker('graph-files','graph-'+i,labels[i],524288,file=>{
    parts[i]=file;
    result.graph=null;delete out.dataset.error;
    if(!parts[0]||!parts[1]){
      out.textContent='Choose the original and edited exports first.';return;
    }
    try{
      const check=graphProof(...parts.map(part=>part?.text));
      const {line,readback,restored}=check;
      result.graph={line,readback,restored};
      const state=x=>x===null?'pending':x?'matches':'differs';
      out.textContent='Line '+line+' · '+check.before+' → '+check.after+'\nReopened copy '+state(readback)+
        ' · restored copy '+state(restored)+'. Verify the selected value and behavior in the editor.';
      if(readback===false||restored===false)out.dataset.error='';
    }catch(e){out.dataset.error='';out.textContent=e.message;}
  });
}
