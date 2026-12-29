import {crc32,inflate} from 'node:zlib';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {empty,pose,timeline} from './sequence.mjs';
import {maxFile,pack,unpack} from './file.mjs';
import {unfilter} from './unfilter.mjs';

const expand=promisify(inflate);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const check=valid=>{if(!valid)throw new Error('Invalid prepared picture.')};

// Accept the browser's flat 8-bit RGB(A) raster. Strip all ancillary chunks,
// verify dimensions before inflation and reject partial or trailing streams.
// No source path, camera metadata or arbitrary client file is retained.
async function raster({width,height,png},read=false){
  const bytes=Buffer.from(await png.arrayBuffer());
  check(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a');
  const chunks=[bytes.subarray(0,8)],compressed=[];
  let channels=0,end=false;
  for(let i=8;i<bytes.length;){
    const length=bytes.readUInt32BE(i),next=i+length+12;
    check(!end&&next<=bytes.length);
    const kind=bytes.toString('latin1',i+4,i+8);
    check(crc32(bytes.subarray(i+4,next-4))===bytes.readUInt32BE(next-4));
    if(i===8){
      check(kind==='IHDR'&&length===13&&bytes.readUInt32BE(i+8)===width&&bytes.readUInt32BE(i+12)===height);
      const color=bytes[i+17];
      check(bytes[i+16]===8&&[2,6].includes(color)&&!bytes.readUIntBE(i+18,3));
      channels=color===2?3:4;
    }else if(kind==='IDAT')compressed.push(bytes.subarray(i+8,next-4));
    else if(kind==='IEND'){check(length===0);end=true}
    else{
      check(/^[a-z][a-zA-Z]{3}$/u.test(kind)&&!['acTL','fcTL','fdAT','tRNS'].includes(kind));
      i=next;continue;
    }
    chunks.push(bytes.subarray(i,next));i=next;
    check(chunks.length<=4096);
  }
  check(end&&compressed.length);
  const stride=width*channels+1,expected=stride*height,input=Buffer.concat(compressed);
  const {buffer,engine}=await expand(input,{info:true,maxOutputLength:expected});
  check(buffer.length===expected&&engine.bytesWritten===input.length);
  for(let y=0;y<height;y++)check(buffer[y*stride]<=4);
  return read?{pixels:unfilter(buffer,width,height,channels),channels}:Buffer.concat(chunks);
}
export const readRaster=picture=>raster(picture,true);

export async function sourcePictures(blob,checkAccess=()=>{}){
  try{
    const {plan,pictures}=await unpack(blob);
    const originals=new Map(),keys=[];
    for(const pic of pictures){
      checkAccess();
      const bytes=await raster(pic),key=digest(bytes);
      keys.push(key);
      if(!originals.has(key))originals.set(key,{width:pic.width,height:pic.height,png:new Blob([bytes],{type:'image/png'})});
    }
    // Store the pictures only once for each project. Stable ordering lets
    // edits to poses, hold lengths and crop reuse the original bytes.
    const ids=[...originals.keys()].sort();
    const stock={plan:{...empty(),rows:ids.map((_,i)=>pose(i))},pictures:ids.map(id=>originals.get(id))};
    const bytes=Buffer.from(await pack(stock).arrayBuffer());
    const rows=plan.rows.map(r=>({...r,source:ids.indexOf(keys[r.source])}));
    const layout={...plan,rows};
    const time=timeline(layout,ids.length);
    return {bytes,sha256:digest(bytes),plan:layout,count:ids.length,time};
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError('Use a complete take with prepared PNG pictures and valid timing.');
  }
}
export async function restoreTake(files,record,checkAccess=()=>{}){
  const {version,plan}=record;
  if(!version||version.size>maxFile)throw new StudioError('Check the stored picture set.',409);
  const parts=[];
  for await(const chunk of files.archiveChunks(version)){
    checkAccess();parts.push(chunk);
  }
  const {pictures}=await unpack(new Blob(parts));
  const time=timeline(plan,pictures.length);
  if(time.frames!==record.frames||time.fps!==record.fps||time.exposures.length!==record.poses)
    throw new StudioError('The stored timing no longer matches this take.',409);
  const bytes=Buffer.from(await pack({plan,pictures}).arrayBuffer());
  checkAccess();
  return {bytes,time};
}
