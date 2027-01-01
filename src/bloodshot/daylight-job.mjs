import {bloodshotRelease} from './release.mjs';
import {mkdir,mkdtemp,open,rm,statfs,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {skyReading} from '../rooms/daylight.mjs';
import {runPreviewCommand} from './preview.mjs';

const MiB=1024*1024;
const failed=()=>new StudioError('Could not read this sky. Check the local Bloodshot 0.1.1 or 0.1.2 installation and try a daylight Radiance HDR panorama.',409);
const stale=()=>new StudioError('Choose a Radiance HDR panorama pinned to this project.',409);
const big=()=>new StudioError('Choose a 2:1 Radiance sky up to 4096 × 2048 and 64 MiB.',409);

// Constrain the decoded dimensions before starting the native reader.
// The actual bytes are copied and verified from a pinned Library version.
async function checkHeader(file){
  const handle=await open(file,'r'),prefix=Buffer.alloc(4096);
  try{
    const {bytesRead}=await handle.read(prefix,0,prefix.length,0);
    const header=prefix.subarray(0,bytesRead).toString('latin1').replaceAll('\r\n','\n');
    const at=header.indexOf('\n\n');
    const lines=header.slice(0,at).split('\n');
    const size=/^[-+]Y +(\d{1,5}) +[-+]X +(\d{1,5}) *\n/u.exec(header.slice(at+2));
    if(at<1||!['#?RADIANCE','#?RGBE'].includes(lines[0])||!lines.includes('FORMAT=32-bit_rle_rgbe')||!size||
       Number(size[1])<2||Number(size[1])*2!==Number(size[2])||Number(size[2])>4096)throw big();
  }finally{await handle.close();}
}

export function daylightJob(host,{libraryFiles,scratchRoot}){
  return async function measure({store,p,response,version,check}){
    const {library}=store;
    const pin=library.skySource(p,version);
    if(!pin)throw stale();
    if(!pin.size||pin.size>64*MiB)throw big();
    const source=library.version(pin.asset_id,pin.version_id);
    const controller=new AbortController(),{signal}=controller;
    const stop=()=>controller.abort();
    const current=()=>{
      check();
      if(signal.aborted||response.destroyed||library.skySource(p,version)?.sha256!==source.sha256)throw stale();
    };
    let dir;
    response.once('close',stop);
    try{
      current();
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      dir=await mkdtemp(join(scratchRoot,'bloodshot-'));
      const {bsize,bavail}=await statfs(dir);
      if(pin.size+128*MiB>bsize*bavail)throw new StudioError('Free space on the Studio host before measuring a sky.',409);
      const file=join(dir,'sky.hdr');
      await writeFile(file,libraryFiles.archiveChunks(source),{flag:'wx',mode:0o600,signal});
      await checkHeader(file);
      current();
      const release=bloodshotRelease(await runPreviewCommand(host,dir,['--version'],signal,10000));
      if(!release)throw failed();
      current();
      const result=await runPreviewCommand(host,dir,['daylight','sky.hdr'],signal,30000);
      current();
      const reading=skyReading({...JSON.parse(result),turn:0,stops:0});
      // 0.1.1 mirrored the panorama's horizontal axis. Correct fresh readings
      // at import only. A saved room already owns its exact light direction.
      if(release==='0.1.1'&&reading.sun)reading.sun.toward[0]=-reading.sun.toward[0]||0;
      return reading;
    }catch(error){
      if(!response.destroyed)throw error instanceof StudioError?error:failed();
    }finally{
      response.off('close',stop);
      if(dir)await rm(dir,{recursive:true,force:true,maxRetries:4});
    }
  };
}
