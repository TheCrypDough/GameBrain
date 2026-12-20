import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {inspectMedia} from '../inspect-media.mjs';
import {measure,frameSize,grid} from './measure.mjs';

const run=promisify(execFile);

// Output uses four 352 × 198 inspection frames, with black bars as needed.
// Their source indices come from a validated cut. A duplicate index should
// produce identical bytes without decoding it twice.
async function inspectJoin({executable,dir,path,container,fps,compare,signal}){
  const {frame,from,to}=compare;
  const request=[frame-1,frame,from-1,to];
  const unique=[...new Set(request)].sort((a,b)=>a-b);
  const size=352*198*4;
  const filter=`setpts=PTS-STARTPTS,fps=${fps}:start_time=0,`+
    `trim=end_frame=${unique.at(-1)+1},select='${unique.map(k=>'eq(n,'+k+')').join('+')}',`+
    'scale=352:198:force_original_aspect_ratio=decrease:force_divisible_by=2,'+
    'pad=352:198:(ow-iw)/2:(oh-ih)/2,setsar=1,format=rgba';
  const {stdout}=await run(executable,['-nostdin','-v','error','-protocol_whitelist','file',
    '-format_whitelist',container,'-threads','2','-i',path,'-map','0:v:0','-filter_threads','1',
    '-vf',filter,'-an','-sn','-dn','-threads','1','-frames:v',String(unique.length),
    '-fps_mode','passthrough','-f','rawvideo','pipe:1'],{cwd:dir,windowsHide:true,
    encoding:'buffer',maxBuffer:unique.length*size+1,timeout:120000,killSignal:'SIGKILL',signal});
  if(stdout.length!==unique.length*size)throw new Error('Missing join frames.');
  return Buffer.concat(request.map(index=>{
    const pos=unique.indexOf(index)*size;
    return stdout.subarray(pos,pos+size);
  }));
}

export async function inspectShots({scratchRoot,libraryFiles,executable,prepared,compare,check,signal}){
  const {window,file,cuts}=prepared;
  const {from,to,fps}=window;
  const container={'video/mp4':'mov','video/webm':'matroska,webm'}[file.preview];
  if(!container)throw new StudioError('Choose a pinned MP4 or WebM.');
  await mkdir(scratchRoot,{recursive:true,mode:0o700});
  const dir=await mkdtemp(join(scratchRoot,'shot-review-'));
  try{
    const path=join(dir,'track.media');
    await libraryFiles.stageVideo(file,path);
    check();
    const info=await inspectMedia(path,{formatWhitelist:container});
    const v=info.streams.find(s=>s.type==='video');
    if(!v||!(v.width*v.height>0&&v.width*v.height<=3840*2160*4)||
      !((v.durationSeconds??info.durationSeconds)*fps+.01>=to))
      throw new StudioError('Check that the primary recording covers this source window.');
    check();
    if(compare){
      const bytes=await inspectJoin({executable,dir,path,container,fps,compare,signal});
      check();
      await libraryFiles.verify(file);
      check();
      return bytes;
    }
    // Use the edit renderer's source clock before trimming. Seeking by input
    // seconds first would move boundaries for variable-rate recordings.
    const filters=`setpts=PTS-STARTPTS,fps=${fps}:start_time=0,trim=start_frame=${from}:end_frame=${to},`+
      `scale=${grid.width}:${grid.height}:flags=area,format=rgb24`;
    const {stdout}=await run(executable,['-nostdin','-v','error','-protocol_whitelist','file',
      '-format_whitelist',container,'-threads','2','-i',path,'-map','0:v:0','-filter_threads','1',
      '-vf',filters,'-an','-sn','-dn','-threads','1','-frames:v',String(to-from),
      '-fps_mode','passthrough','-f','rawvideo','pipe:1'],{cwd:dir,windowsHide:true,
      encoding:'buffer',maxBuffer:Math.max(65536,(to-from)*frameSize+1),timeout:120000,killSignal:'SIGKILL',signal});
    check();
    const result=measure(stdout,window,cuts);
    await libraryFiles.verify(file);
    check();
    // The renderer rebases the first video timestamp to zero. A browser
    // can keep a lead-in before that picture in a fragmented MP4.
    return {...result,videoStart:Math.max(0,v.startSeconds??0)};
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError('Could not read all requested frames. Check local FFmpeg and try a shorter primary range.',409);
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:3})}
}
