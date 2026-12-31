import {validateMotion} from './pose-take.mjs';

function wait(video,event,signal,change){
  return new Promise((resolve,reject)=>{
    function finish(error){
      clearTimeout(timeout);
      video.removeEventListener(event,ready);
      video.removeEventListener('error',fail);
      signal.removeEventListener('abort',abort);
      if(error)reject(error);else resolve();
    }
    const ready=()=>finish(),fail=()=>finish(new Error('Could not read this clip. Try an MP4 or WebM this browser plays.'));
    const abort=()=>finish(signal.reason);
    const timeout=setTimeout(fail,12000);
    video.addEventListener(event,ready);
    video.addEventListener('error',fail);
    signal.addEventListener('abort',abort);
    try{signal.throwIfAborted();change();}catch(error){finish(error);}
  });
}
export async function openVideo(video,url,signal){
  await wait(video,'loadeddata',signal,()=>{video.src=url;video.load();});
  const {videoWidth:w,videoHeight:h,duration}=video;
  if(!Number.isFinite(duration)||duration<2||duration>86400||Math.min(w,h)<64||w*h>4096*2160)
    throw new Error('Use a clip of at least two seconds, up to 4K.');
  const scale=Math.min(1,1280/Math.max(w,h));
  return {width:Math.round(w*scale),height:Math.round(h*scale),duration};
}
function frame(video,time,signal){
  const goal=Math.min(time,video.duration-.001);
  if(!video.seeking&&Math.abs(video.currentTime-goal)<.0001&&video.readyState>=2)return;
  return wait(video,'seeked',signal,()=>{video.currentTime=goal;});
}

function send(worker,message,signal){
  return new Promise((resolve,reject)=>{
    function finish(error,data){
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      if(error)reject(error);else resolve(data);
    }
    const abort=()=>finish(signal.reason);
    const fail=()=>finish(new Error('The pose detector could not run. Check the local setup and use a browser with worker WebGL 2.'));
    const timer=setTimeout(fail,30000);
    worker.onerror=worker.onmessageerror=fail;
    worker.onmessage=e=>e.data.error?fail():finish(null,e.data);
    signal.addEventListener('abort',abort);
    try{signal.throwIfAborted();worker.postMessage(message,message.image?[message.image]:[]);}
    catch(error){message.image?.close();finish(error);}
  });
}
export async function traceVideo({video,width,height,start,seconds,fps,signal,draw}){
  if(!window.Worker||!window.OffscreenCanvas||!window.createImageBitmap)
    throw new Error('Use a browser with OffscreenCanvas and WebGL 2, or try the practice wave.');
  const count=seconds*fps+1,frames=[];
  if(start<0||start+seconds>video.duration+.001)throw new Error('Choose a shorter range inside the clip.');
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false});
  const worker=new Worker(location.pathname+'/detect.mjs',{type:'module'});
  try{
    await send(worker,{start:true},signal);
    for(let i=0;i<count;i++){
      signal.throwIfAborted();
      await frame(video,start+i/fps,signal);
      ctx.drawImage(video,0,0,width,height);
      const image=await createImageBitmap(canvas);
      const {row,multiple}=await send(worker,{image,ms:Math.round(i*1000/fps)},signal);
      if(multiple)throw new Error('The detector found two people. Choose a shot of one performer.');
      frames.push(row);
      draw(row,i,count);
    }
    const take={width,height,fps,frames};
    validateMotion(take);
    return take;
  }finally{
    worker.terminate();
    canvas.width=canvas.height=1;
  }
}
