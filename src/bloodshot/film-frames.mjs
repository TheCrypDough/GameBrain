// The input is the verified, short Studio excerpt. Render from decoded
// samples on its own clock, independent of display refresh and dropped frames.
import {Input,BlobSource,BufferSource,MP4,Output,BufferTarget,Mp4OutputFormat,
  Conversion,canEncodeVideo,QUALITY_HIGH} from '../look/mediabunny.min.mjs';

export class PrintIssue extends Error {}
export function need(ok,message){
  if(!ok)throw new PrintIssue(message);
}

async function verify(buffer,width,height,fps,count,sound){
  const output=new Input({source:new BufferSource(buffer),formats:[MP4]});
  try{
    const v=await output.getPrimaryVideoTrack(),a=await output.getPrimaryAudioTrack();
    need(v&&await v.getCodec()==='avc'&&await v.getDisplayWidth()===width&&await v.getDisplayHeight()===height&&
      (await v.computePacketStats()).packetCount===count&&Math.abs(await v.getFirstTimestamp())<.002&&
      Math.abs(await v.computeDuration()-count/fps)<.002,'The finished picture changed timing. Try another browser.');
    need(sound===null?!a:a&&await a.getCodec()==='aac'&&Math.abs(await a.computeDuration()-sound)<.025,
      'The sound changed timing. Try another browser or choose a silent excerpt.');
  }finally{output.dispose();}
}

async function write(input,{width,height,fps,frames,paint,limit}){
  const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack();
  need(video&&frames>=1&&frames<=30*fps&&await video.getDisplayWidth()===width&&
    await video.getDisplayHeight()===height,'Check the size and length of the original clip.');
  need(await video.canDecode()&&await canEncodeVideo('avc',{width,height,quality:QUALITY_HIGH}),
    'This browser needs H.264 playback and encoding. Try the current desktop version of Chrome.');
  const target=new BufferTarget(),format=new Mp4OutputFormat();
  target.onwrite=(_,end)=>need(end<=limit,'The movie grew too large. Use a shorter shot.');
  const canvas=new OffscreenCanvas(width,height);
  const ctx=canvas.getContext('2d',{willReadFrequently:true,alpha:false});
  let count=0;
  // The excerpt already contains the chosen AAC sound, if any. Allow
  // packet copy so a browser without an AAC encoder can keep that sound.
  const conversion=await Conversion.init({
    input,output:new Output({target,format}),tracks:'primary',tags:{},
    audio:audio?{codec:'aac'}:{discard:true},
    video:{codec:'avc',quality:QUALITY_HIGH,allowTransformationMetadata:false,
      process(sample){
        need(count<frames&&Math.abs(sample.timestamp*fps-count)<.05,
          'The picture no longer matches this track. Try a new selection.');
        sample.draw(ctx,0,0,width,height);
        paint(ctx,count);
        count++;
        if(count===1||count%4===0||count===frames)postMessage({count});
        return canvas;
      }}
  });
  need(conversion.isValid&&conversion.utilizedTracks.includes(video)&&(!audio||conversion.utilizedTracks.includes(audio)),
    'This browser could not prepare all the tracks. Try another browser or select a silent clip.');
  await conversion.execute();
  const buffer=target.buffer;
  need(count===frames&&buffer?.byteLength&&buffer.byteLength<=limit,'The movie is incomplete. Try a shorter section.');
  await verify(buffer,width,height,fps,count,audio?await audio.computeDuration():null);
  return {buffer,sound:!!audio,count};
}

export async function encodeMovie(clip,model){
  const input=new Input({source:new BlobSource(clip),formats:[MP4]});
  try{return await write(input,model);}
  finally{input.dispose();}
}
