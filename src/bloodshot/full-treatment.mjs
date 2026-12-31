import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {pipeline} from 'node:stream/promises';
import {Worker} from 'node:worker_threads';
import {StudioError} from '../studio-fields.mjs';

const failed=()=>new StudioError('The full look did not finish. Try a shorter range or use color only.',409);

// Bound memory to the pipe buffers, grade scratch space and one picture in
// flight. Never accumulate an uncompressed movie or pass author text to a tool.
async function* paint(stream,worker,bytes,{frames,correction:{start,end}},signal){
  let i=0,used=0,frame=new Uint8ClampedArray(bytes);
  for await(const chunk of stream){
    for(let pos=0;pos<chunk.length;){
      signal.throwIfAborted();
      if(i>=frames)throw failed();
      const n=Math.min(bytes-used,chunk.length-pos);
      frame.set(chunk.subarray(pos,pos+n),used);
      used+=n;pos+=n;
      if(used!==bytes)continue;
      let output=frame;
      if(i>=start&&i<end){
        worker.postMessage(frame,[frame.buffer]);
        [output]=await once(worker,'message',{signal});
        if(output.byteLength!==bytes)throw failed();
      }
      yield Buffer.from(output.buffer,output.byteOffset,bytes);
      used=0;i++;
      frame=new Uint8ClampedArray(bytes);
    }
  }
  if(used!==0||i!==frames)throw failed();
}

export async function fullTreatment({dir,ffmpeg,env,size,range,signal:caller}){
  const {fps,correction:{look:{grade,palette}}}=range;
  const [width,height]=size;
  if(![24,30].includes(fps)||!((width===1280&&height===720)||(width===720&&height===1280)))throw failed();
  const stop=new AbortController();
  const signal=AbortSignal.any([caller,stop.signal,AbortSignal.timeout(180000)]);
  signal.throwIfAborted();
  const base=['-v','error','-nostdin','-xerror','-filter_threads','1','-threads','2'];
  const source=['-protocol_whitelist','file','-format_whitelist','mov','-i','review.mp4'];
  const options={cwd:dir,env,windowsHide:true};
  const done=[],children=[];
  let worker;
  const cancel=()=>stop.abort();
  const halt=()=>{
    for(const job of children)if(job.pid&&job.exitCode===null&&job.signalCode===null&&!job.killed)job.kill('SIGKILL');
  };
  function run(args,stdio){
    const job=spawn(ffmpeg,[...base,...args],{...options,stdio});
    children.push(job);
    job.once('error',cancel);
    done.push(new Promise(resolve=>job.once('close',code=>{
      if(code!==0)cancel();
      resolve(code);
    })));
    return job;
  }
  signal.addEventListener('abort',halt,{once:true});
  try{
    worker=new Worker(new URL('./treatment-worker.mjs',import.meta.url),{
      workerData:{width,height,look:{grade,palette}},env:{},execArgv:[]
    });
    worker.once('error',cancel);
    worker.once('exit',cancel);
    const read=run([...source,'-map','0:v:0','-an','-sn','-dn','-fps_mode','passthrough',
      '-pix_fmt','rgba','-threads','1','-f','rawvideo','pipe:1'],['ignore','pipe','ignore']);
    const write=run(['-n','-protocol_whitelist','pipe','-f','rawvideo','-pix_fmt','rgba',
      '-video_size',width+'x'+height,'-framerate',String(fps),'-i','pipe:0',...source,
      '-map','0:v:0','-map','1:a:0?','-map_metadata','-1','-map_metadata:s','-1','-map_chapters','-1',
      '-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-preset','veryfast','-threads','2',
      '-c:a','copy','-movie_timescale','48000','-fs',String(96*1024*1024+1),'-movflags','+faststart','trial.mp4'],
      ['pipe','ignore','ignore']);
    await pipeline(read.stdout,input=>paint(input,worker,width*height*4,range,signal),write.stdin,{signal});
    await Promise.all(done);
    signal.throwIfAborted();
  }catch{
    throw failed();
  }finally{
    signal.removeEventListener('abort',halt);
    halt();
    await Promise.all([...done,worker?.terminate()]);
  }
}
