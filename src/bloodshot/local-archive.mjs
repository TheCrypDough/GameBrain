// Browser downloads share one store-only ZIP writer. Keep each movie
// in its own Blob and read bounded slices, including on small devices.
export async function localArchive(files,signal,progress=()=>{}){
  const {Zip,ZipPassThrough,strToU8}=await import('../cast/fflate.module.js');
  signal.throwIfAborted();
  const parts=[],stride=1024*1024;
  let complete=false,done=0;
  const total=Object.values(files).reduce((n,v)=>n+(v instanceof Blob?v.size:0),0);
  const archive=new Zip((err,data,last)=>{
    if(err)throw err;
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
