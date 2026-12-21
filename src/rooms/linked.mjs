import { basename,join } from 'node:path';
import { homedir } from 'node:os';
import { regularFile } from '../studio-files.mjs';
import { StudioError } from '../studio-fields.mjs';
import { inspectionPage } from './inspect.mjs';

const layers=['Ground.blend','Architecture.blend','Props.blend'];
const size=1024*1024;
const suspect=()=>new StudioError('The linked set did not pass its file check. Try the engine kit alone.',409);

async function bytes(path,limit){
  const {handle,info}=await regularFile(path);
  try{
    if(info.size<12||info.size>limit)throw suspect();
    const data=Buffer.alloc(info.size);
    for(let n=0;n<data.length;){
      const {bytesRead}=await handle.read(data,n,data.length-n,n);
      if(!bytesRead)throw suspect();
      n+=bytesRead;
    }
    return data;
  }finally{await handle.close();}
}

function check(report,m){
  const {parts,images}=report;
  if(report.format!=='gamebrain.set.v1'||report.metres!==true||report.axes.join('/')!=='east/north/up'||
    report.visual!==m.files['layout.glb'].sha256||report.collision!==m.files['collision.glb'].sha256||
    report.frames!==Math.max(1,m.film.frames.length)||report.fps!==m.film.fps||
    parts.length!==m.geometry.objects||new Set(parts.map(v=>v.name)).size!==parts.length||
    parts.reduce((n,v)=>n+v.triangles,0)!==m.geometry.triangles||
    new Set(parts.flatMap(v=>v.proxies)).size!==m.collision.objects)throw suspect();
  const maps=new Map(m.geometry.maps.map(v=>[v.name,v.size]));
  const id=v=>typeof v==='string'&&/^[a-z0-9-]{1,60}$/u.test(v);
  for(const im of images){
    if(!layers.includes(im.file)||!maps.has(im.name)||im.width!==maps.get(im.name)||im.height!==im.width||
      !Number.isSafeInteger(im.packedBytes)||im.packedBytes<=0)throw suspect();
  }
  for(const p of parts){
    if(!id(p.name)||!layers.includes(p.file)||!p.proxies.every(id)||!Number.isSafeInteger(p.triangles)||p.triangles<1||
      (p.parent!==null&&!parts.some(v=>v.name===p.parent&&v.file===p.file))||
      [p.pivot,p.min,p.max].some(v=>!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))||
      p.slots.some(s=>!id(s.name)||s.maps.some(n=>!images.some(v=>v.file===p.file&&v.name===n))))throw suspect();
  }
}

async function frames(scratch,{gate,frames,parts}){
  if(!gate)return null;
  if(gate.width!==96||gate.height!==54||frames>480)throw suspect();
  const count=gate.width*gate.height,total=frames*count*2;
  const source=await bytes(join(scratch,'frames.bin'),total);
  if(source.length!==total)throw suspect();
  const packets=[],runs=Buffer.alloc(count*4);
  for(let i=0;i<frames;i++){
    const end=(i+1)*count*2;
    let n=0;
    for(let j=end-count*2;j<end;){
      const word=source.readUInt16LE(j),start=j;
      if((word&1023)>parts.length||word>=16384)throw suspect();
      do{j+=2;}while(j<end&&word===source.readUInt16LE(j));
      runs.writeUInt16LE(word,n);runs.writeUInt16LE((j-start)/2,n+2);n+=4;
    }
    packets.push(runs.toString('base64',0,n));
  }
  return packets;
}

export async function readSet(scratch,manifest,version){
  const docs={};
  const privateText=[basename(scratch),scratch,homedir()].filter(s=>s.length>5)
    .flatMap(s=>[s,s.replaceAll('\\','/')]);
  let limit=160*size;
  for(const name of ['Stage.blend',...layers]){
    const data=await bytes(join(scratch,name),limit);
    if(data.subarray(0,7).toString()!=='BLENDER'||privateText.some(s=>data.includes(s)))throw suspect();
    docs['native/'+name]=data;
    limit-=data.length;
  }
  const file=await bytes(join(scratch,'parts.json'),4*size);
  if(privateText.some(s=>file.includes(s)))throw suspect();
  const report=JSON.parse(file);
  check(report,manifest);
  docs['native/parts.json']=file;
  const samples=await frames(scratch,report);
  docs['native/Inspect.html']=await inspectionPage({...report,samples},manifest,version);
  return docs;
}
