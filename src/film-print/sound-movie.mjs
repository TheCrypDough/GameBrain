import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {inspectMedia} from '../inspect-media.mjs';
import {hz,maxTime,samples} from '../sound-edit/mix.mjs';
import {inspectMix} from '../sound-edit/pcm.mjs';
import {encodedMovie,outputOptions} from './encode.mjs';

const run=promisify(execFile);

function raster({width,height,rotation=0}={}){
  if(![width,height].every(v=>Number.isSafeInteger(v)&&v>=2&&v<=4096)||
     width*height>4096*2160||rotation%90!==0)
    throw new StudioError('Choose a video up to 4096 × 2160 or its portrait equivalent, with a right-angle orientation.',409);
  const even=n=>n+(n%2);
  return (rotation%180?[height,width]:[width,height]).map(even);
}

export async function printSoundMovie(job,{scratchRoot,executable,probe}){
  const {libraryFiles,movie,mix,frames,fps,check,save,signal}=job;
  if(!Number.isSafeInteger(fps)||fps<1||fps>60||!Number.isSafeInteger(frames)||frames<1||frames>fps*maxTime)
    throw new StudioError('Check the picture clock. Use 1–60 fps and up to 30 seconds.');
  const length=samples(frames,fps);
  if(mix.size!==44+4*length)throw new StudioError('Pin the mix again at this picture length.',409);
  let work;
  try{
    check();
    await mkdir(scratchRoot,{recursive:true,mode:0o700});
    work=await mkdtemp(join(scratchRoot,'sound-movie-'));
    const wav=join(work,'mix.wav'),path=join(work,'print.mp4'),picture=join(work,'movie');
    await libraryFiles.stageAudio(mix,wav);
    if(inspectMix(await readFile(wav))!==length/hz)throw new StudioError('Check the sound edit length.',409);
    check();
    await libraryFiles.stageVideo(movie,picture);
    const {streams}=await inspectMedia(picture,{executable:probe,formatWhitelist:'mov,matroska,webm'});
    const [width,height]=raster(streams.find(s=>s.type==='video'));
    const format=movie.filename.toLowerCase().endsWith('.webm')?'matroska':'mov';
    // Keep the original speed. Convert to the scene clock, then cut or
    // extend the last picture. Let both streams run to their own end so a
    // short film never loses its last AAC packet.
    const filter='[0:v:0]setpts=PTS-STARTPTS,fps='+fps+':round=up,'+
      'tpad=stop_mode=clone:stop='+frames+',trim=end_frame='+frames+',settb=1/'+fps+',setpts=N,'+
      'pad='+width+':'+height+':0:0[picture]';
    const input=(filename,type)=>['-protocol_whitelist','file','-threads','2','-f',type,'-i',filename];
    check();
    const args=['-v','error','-nostdin','-filter_complex_threads','1',...input(picture,format),...input(wav,'wav'),
      '-filter_complex',filter,'-r',String(fps),...outputOptions(path,'1:a:0','[picture]')];
    await run(executable,args,{signal,windowsHide:true,timeout:240000,maxBuffer:32768});
    check();
    const result=await encodedMovie({path,probe,frames,fps,width,height,channels:2});
    check();
    return await save({...result,filename:'sound-movie.mp4'});
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError('Check the pinned MP4 or WebM and local FFmpeg and ffprobe. Your movie and WAV are unchanged.',409);
  }finally{
    if(work)await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
