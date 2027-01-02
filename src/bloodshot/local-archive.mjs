// Browser downloads share one store-only ZIP writer. Keep each movie
// in its own Blob and read bounded slices, including on small devices.
// ZipPassThrough emits a data descriptor after every entry. In Three r188
// the final directory clears that bit because it already knows the sizes.
// Restore it in the writer's final directory chunk only, never in a payload.
function describeStreams(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const end=bytes.length-22;
  if(end<0||view.getUint32(end,true)!==0x06054b50||view.getUint32(end+12,true)!==end)
    throw Error('Missing ZIP directory');
  const entries=view.getUint16(end+10,true);
  let at=0;
  for(let i=0;i<entries;i++){
    if(at+46>end||view.getUint32(at,true)!==0x02014b50||view.getUint16(at+10,true)!==0)
      throw Error('Unexpected ZIP entry');
    bytes[at+8]|=8;
    at+=46+view.getUint16(at+28,true)+view.getUint16(at+30,true)+view.getUint16(at+32,true);
  }
  if(at!==end)throw Error('Incomplete ZIP directory');
}

export async function localArchive(files,signal,progress=()=>{}){
  const {Zip,ZipPassThrough,strToU8}=await import('../cast/fflate.module.js');
  signal.throwIfAborted();
  const parts=[],stride=1024*1024;
  let complete=false,done=0;
  const total=Object.values(files).reduce((n,v)=>n+(v instanceof Blob?v.size:0),0);
  const archive=new Zip((err,data,last)=>{
    if(err)throw err;
    if(last)describeStreams(data);
    if(data.length)parts.push(data);
    if(last)complete=true;
  });
  for(const [name,data] of Object.entries(files)){
    signal.throwIfAborted();
    const stream=new ZipPassThrough(name);
    stream.mtime=new Date(2000,0,1);
    archive.add(stream);
    if(typeof data==='string'){
      stream.push(strToU8(data),true);
      continue;
    }
    if(!(data instanceof Blob)||!data.size)throw Error('Missing project file');
    for(let at=0;at<data.size;at+=stride){
      const bytes=await data.slice(at,at+stride).arrayBuffer();
      signal.throwIfAborted();
      stream.push(new Uint8Array(bytes),at+stride>=data.size);
      done+=bytes.byteLength;
      progress(Math.round(100*done/total));
    }
  }
  archive.end();
  if(!complete)throw Error('Incomplete ZIP');
  return new Blob(parts,{type:'application/zip'});
}
