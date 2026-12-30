// Runs only in a dedicated worker. Input and output stay in this browser.
// Read file containers only. Never resolve playlists or network media sources.
import {
  Input, BlobSource, BufferSource, MP4, WEBM, QTFF, Conversion, Output, BufferTarget,
  Mp4OutputFormat, WebMOutputFormat, canEncodeVideo, canEncodeAudio, QUALITY_HIGH
} from './mediabunny.min.mjs';
import {gradePixels} from './grade.mjs';

// By default, Conversion can carry track names even when tags are disabled.
// Start fresh with the timings and encoder hints, never the input labels.
class CleanOutput extends Output {
  addVideoTrack(source,{frameRate,maximumPacketCount}={}){
    return super.addVideoTrack(source,{frameRate,maximumPacketCount});
  }
  addAudioTrack(source,{maximumPacketCount}={}){
    return super.addAudioTrack(source,{maximumPacketCount});
  }
}

const formats=[MP4,WEBM,QTFF];
const limit=128*1024*1024;
class ClipIssue extends Error {}
function check(ok,message){
  if(!ok)throw new ClipIssue(message);
}

async function sizeOf(track){
  const width=await track.getDisplayWidth(),height=await track.getDisplayHeight();
  const area=await track.getCodedWidth()*await track.getCodedHeight();
  check(area<=64000000&&width>=2&&height>=2&&width*height<=64000000,
    'Choose a smaller source under 64 megapixels per frame.');
  const scale=Math.min(1,1920/Math.max(width,height),Math.sqrt(2073600/(width*height)));
  const even=n=>Math.max(2,Math.floor(n*scale/2)*2);
  return {width:even(width),height:even(height)};
}

async function chooseFormat(size,audio,format){
  for(const [ext,video,sound,Writer] of [
    ['mp4','avc','aac',Mp4OutputFormat],
    ['webm','vp9','opus',WebMOutputFormat],
    ['webm','vp8','opus',WebMOutputFormat]
  ]){
    if(format!=='auto'&&format!==ext)continue;
    if(!await canEncodeVideo(video,{...size,quality:QUALITY_HIGH}))continue;
    if(audio&&!await canEncodeAudio(sound,audio))continue;
    return {ext,video,sound,Writer};
  }
  throw new ClipIssue(format==='auto'?
    'This browser cannot encode that combination. Try a silent clip or another browser.':
    'That format is unavailable here. Try Automatic or turn off sound.');
}

async function verify(buffer,sound){
  const output=new Input({source:new BufferSource(buffer),formats});
  try{
    const video=await output.getPrimaryVideoTrack();
    const audio=await output.getPrimaryAudioTrack();
    check(video&&await video.computeDuration()>0,'No picture was written. Try a different clip or range.');
    check(sound?audio&&await audio.computeDuration()>await audio.getFirstTimestamp():!audio,
      'The sound could not be rendered. Choose a section with sound or turn it off.');
  }finally{output.dispose();}
}

async function render(input,{start,end,look,sound,format}){
  check(Number.isFinite(start)&&start>=0&&end-start>=.1&&end-start<=30,
    'Choose a section between 0.1 and 30 seconds.');
  const track=await input.getPrimaryVideoTrack();
  check(track,'Choose a clip with a video track.');
  const size=await sizeOf(track);
  check(await track.canDecode(),'This browser cannot read the video for export. Try a different source.');
  const audio=sound?await input.getPrimaryAudioTrack():null;
  if(sound){
    check(audio,'This clip has no audio track. Turn off sound to continue.');
    check(await audio.canDecode(),'This browser cannot read the audio. Turn off sound or try another source.');
    check(await audio.getFirstTimestamp()<end&&await audio.computeDuration()>start,
      'Choose a section containing audio or turn off sound.');
  }
  const channels=audio?{numberOfChannels:Math.min(2,await audio.getNumberOfChannels()),sampleRate:48000}:null;
  const {ext,video,sound:codec,Writer}=await chooseFormat(size,channels,format);
  const target=new BufferTarget();
  target.onwrite=(_start,end)=>check(end<=limit,'This export is too large. Choose a shorter section.');
  const output=new CleanOutput({target,format:new Writer()});
  const {width,height}=size;
  const canvas=new OffscreenCanvas(width,height);
  const ctx=canvas.getContext('2d',{willReadFrequently:true,alpha:false});
  let count=0,percent=-1;
  const conversion=await Conversion.init({
    input,output,tracks:'primary',tags:{},copy:false,trim:{start,end},
    audio:audio?{codec,...channels}:{discard:true},
    video:{...size,fit:'contain',allowTransformationMetadata:false,codec:video,quality:QUALITY_HIGH,
      process(frame){
        check(++count<=1800,'Choose a shorter range with up to 1,800 frames.');
        ctx.clearRect(0,0,width,height);
        frame.draw(ctx,0,0,width,height);
        const pixels=ctx.getImageData(0,0,width,height);
        ctx.putImageData(new ImageData(gradePixels(pixels.data,width,height,look),width,height),0,0);
        return canvas;
      }}
  });
  check(conversion.isValid&&conversion.utilizedTracks.includes(track)&&(!audio||conversion.utilizedTracks.includes(audio)),
    'The browser could not prepare every selected track. Try a different format.');
  conversion.onProgress=progress=>{
    const next=Math.min(99,Math.round(progress*100));
    if(next>percent){percent=next;postMessage({percent});}
  };
  await conversion.execute();
  const buffer=target.buffer;
  check(count&&buffer?.byteLength>0&&buffer.byteLength<=limit,'Choose a shorter range containing video.');
  await verify(buffer,sound);
  postMessage({buffer,ext,...size,count},[buffer]);
}

self.onmessage=async({data})=>{
  let input;
  try{
    input=new Input({source:new BlobSource(data.file),formats});
    await render(input,data);
  }catch(error){
    postMessage({error:error instanceof ClipIssue?error.message:
      'This clip could not be rendered here. Try a different format or a shorter section.'});
  }finally{input?.dispose();}
};
