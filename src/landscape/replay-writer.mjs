// This module is loaded by Studio only when the creator asks for a video.
// Each frame is drawn at its own simulation time. GPU speed only affects
// the time it takes to finish, not how fast the finished film plays.
import {BufferTarget,Output,CanvasSource,canEncodeVideo,Mp4OutputFormat,WebMOutputFormat,
  BufferSource,Input,MP4,WEBM} from '../look/mediabunny.min.mjs';
import {replayRate} from './ride-reel.mjs';

const bitrate=6000000,limit=64*1024*1024;
const formats=[
  ['mp4','avc',Mp4OutputFormat],
  ['webm','vp9',WebMOutputFormat],
  ['webm','vp8',WebMOutputFormat]
];
export async function encodeRun({canvas,signal,count,draw,progress,rate=replayRate}){
  if(!Number.isInteger(rate)||rate<1||rate>60||!Number.isInteger(count)||count<3||count>30*rate)throw new Error('Check the selected frames.');
  const {width,height}=canvas;
  if(!width||!height||width*height>1920*1080)throw new Error('Check the canvas.');
  for(const [ext,codec,Writer] of formats){
    signal.throwIfAborted();
    if(!await canEncodeVideo(codec,{width,height,bitrate}))continue;
    const target=new BufferTarget();
    target.onwrite=(_start,end)=>{if(end>limit)throw new Error('Choose a shorter selection.');};
    const output=new Output({target,format:new Writer()});
    const source=new CanvasSource(canvas,{codec,bitrate,keyFrameInterval:1});
    output.addVideoTrack(source,{frameRate:rate});
    try{
      await output.start();
      for(let i=0;i<count;i++){
        signal.throwIfAborted();
        draw(i);
        await source.add(i/rate,1/rate);
        if(i%4===0||i===count-1){
          progress(i+1);
          await new Promise(resolve=>setTimeout(resolve,0));
        }
      }
      signal.throwIfAborted();
      await output.finalize();
    }catch(error){
      await output.cancel().catch(()=>{});
      throw error;
    }
    signal.throwIfAborted();
    const buffer=target.buffer;
    if(!buffer?.byteLength||buffer.byteLength>limit)throw new Error('Check the output size.');
    const file=new Input({formats:[MP4,WEBM],source:new BufferSource(buffer)});
    try{
      const track=await file.getPrimaryVideoTrack();
      if(!track||Math.abs(await track.computeDuration()-count/rate)>.01||
        await track.getDisplayWidth()!==width||await track.getDisplayHeight()!==height||
        await file.getPrimaryAudioTrack())throw new Error('Incomplete replay.');
    }finally{file.dispose();}
    return {ext,blob:new Blob([buffer],{type:'video/'+ext})};
  }
  return null;
}
