// The input is the verified, short Studio excerpt. Render from decoded
// samples on its own clock, independent of display refresh and dropped frames.
import {Input,BlobSource,BufferSource,MP4,Output,BufferTarget,Mp4OutputFormat,
  Conversion,canEncodeVideo,QUALITY_HIGH} from '../look/mediabunny.min.mjs';
import {paintPrint} from './surface-ink.mjs';
import {foregroundAt} from './foreground.mjs';

const limit=64*1024*1024;
class PrintIssue extends Error {}
function need(ok,message){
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

async function write(input,{mesh,texture,options,fps}){
  const {width,height,frames}=mesh;
  const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack();
  need(video&&frames.length>=2&&frames.length<=180&&await video.getDisplayWidth()===width&&
    await video.getDisplayHeight()===height,'Choose the original clip and track the surface again.');
  need(await video.canDecode()&&await canEncodeVideo('avc',{width,height,quality:QUALITY_HIGH}),
    'This browser needs H.264 playback and encoding. Try the current desktop version of Chrome.');
  const target=new BufferTarget(),format=new Mp4OutputFormat();
  target.onwrite=(_,end)=>need(end<=limit,'The movie grew past 64 MiB. Use a shorter shot.');
  const canvas=new OffscreenCanvas(width,height);
  const ctx=canvas.getContext('2d',{willReadFrequently:true,alpha:false});
  const hits=Array(frames.length).fill(null);
  let count=0,printed=0;
  // The excerpt already contains the chosen AAC sound, if any. Allow
  // packet copy so a browser without an AAC encoder can keep that sound.
  const conversion=await Conversion.init({
    input,output:new Output({target,format}),tracks:'primary',tags:{},
    audio:audio?{codec:'aac'}:{discard:true},
    video:{codec:'avc',quality:QUALITY_HIGH,allowTransformationMetadata:false,
      process(sample){
        need(count<frames.length&&Math.abs(sample.timestamp*fps-count)<.05,
          'The picture no longer matches this track. Try a new selection.');
        sample.draw(ctx,0,0,width,height);
        const cover=foregroundAt(options.foreground,count);
        if(paintPrint(ctx,frames[count].vertices,texture,options,hit=>{hits[count]=hit;},cover))printed++;
        count++;
        if(count===1||count%4===0||count===frames.length)postMessage({count});
        return canvas;
      }}
  });
  need(conversion.isValid&&conversion.utilizedTracks.includes(video)&&(!audio||conversion.utilizedTracks.includes(audio)),
    'This browser could not prepare all the tracks. Try another browser or select a silent clip.');
  await conversion.execute();
  need(printed,'No print was visible. Check the foreground, opacity and PNG transparency.');
  const buffer=target.buffer;
  need(count===frames.length&&buffer?.byteLength&&buffer.byteLength<=limit,'The movie is incomplete. Try a shorter section.');
  await verify(buffer,width,height,fps,count,audio?await audio.computeDuration():null);
  postMessage({buffer,sound:!!audio,count,printed,hits},[buffer]);
}

self.onmessage=async({data})=>{
  let input;
  try{
    input=new Input({source:new BlobSource(data.clip),formats:[MP4]});
    await write(input,data);
  }catch(error){
    postMessage({error:error instanceof PrintIssue?error.message:
      'The local movie could not be finished. Try a shorter selection or a different browser.'});
  }finally{input?.dispose();}
};
