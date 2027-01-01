import { StudioError } from '../studio-fields.mjs';
import { timestamp, subRip, webVtt } from '../workspace/caption-text.mjs';
import { editClock } from '../joins/timing.mjs';
import {clockInstructions} from './clock-copy.mjs';

// Bloodshot v0.1.1 and v0.1.2 project v1. Time is measured in project frames. One
// placement can reuse a source without sharing any of its trim controls.
const extension={'video/mp4':'mp4','video/webm':'webm','audio/mpeg':'mp3','audio/wav':'wav'};
export const numbered=(kind,n)=>kind+String(n+1).padStart(2,'0');
export const gainDb=ratio=>Math.round(20000*Math.log10(ratio))/1000;
const need=(ok,message)=>{if(!ok)throw new StudioError(message,409);};

// The MP4 edit list can report e.g. 4.708008 seconds for 113 pictures
// at 24 fps. Trust that last picture only when the stream count, rate
// and millisecond endpoint all agree. Keep audio and conversions strict.
export function sourceFrames(stream,seconds,fps){
  const count=stream.frameCount;
  const [n,d]=(stream.frameRate??'').split('/').map(Number);
  if(stream.type==='video'&&Number.isSafeInteger(count)&&count>0&&n/d===fps&&
    Math.abs(seconds-count/fps)<=.00050051&&Math.round(seconds*1000)===Math.round(count*1000/fps))
    return count;
  return Math.floor((seconds+.00000051)*fps);
}

export function sourceList(items){
  const sources=new Map();
  for(const file of items){
    if(sources.has(file.id))continue;
    need(Object.hasOwn(extension,file.preview),'Use a pinned MP4, WebM, MP3 or WAV version.');
    const key=numbered('source',sources.size);
    sources.set(file.id,{key,path:'media/'+key+'.'+extension[file.preview],version:file});
  }
  return sources;
}

export function projectFile(size,rate,sources,clips,marks){
  const media=Object.fromEntries([...sources.values()].map(file=>[file.key,file.path]));
  const markers=Object.fromEntries(marks.map(id=>[id,{clip:id,edge:'start',offset:0}]));
  return {version:1,size,rate:String(rate),media,markers,clips};
}

const stamp=n=>timestamp(n);
const json=x=>JSON.stringify(x,null,2)+'\n';
export function cutPlan(recipe,rate){
  const {frames,exact,shots}=editClock(recipe.clips,rate);
  const size=recipe.format==='portrait'?[720,1280]:[1280,720];
  const timeline=recipe.clips.map((row,i)=>({
    id:numbered('shot',i),at:shots[i].first,in:Math.round(row.start_ms*rate/1000),
    duration:shots[i].until-shots[i].first,startMs:row.start_ms,endMs:row.end_ms
  }));
  return {size,frames,exact,rate,timeline};
}

export function pictureTrack(plan,recipe,sources){
  const {rate,timeline}=plan;
  return timeline.map((point,i)=>{
    const file=sources.get(recipe.clips[i].version_id);
    const {id,at,duration}=point;
    const last=point.in+duration;
    need(duration>0&&last<=file.frames,
      'Shot '+(i+1)+' needs source frames through '+(last-1)+' at '+rate+' fps. Shorten its out point or match the source rate.');
    const level=recipe.narration&&file.hasAudio?{gain_db:gainDb(0.3)}:{};
    return {id,src:file.key,track:0,at,in:point.in,duration,fit:'contain',...level};
  });
}

function audioTrack({rate,frames},recipe,sources){
  const result=[];
  const round=ms=>Math.round(ms*rate/1000);
  if(recipe.narration){
    const voice=sources.get(recipe.narration.version_id);
    need(voice.frames>0,'The narration needs at least one frame of sound.');
    result.push({id:'narration',src:voice.key,track:1,video:false,at:0,in:0,duration:Math.min(frames,voice.frames)});
  }
  for(const [i,cue] of (recipe.audioCues??[]).entries()){
    const file=sources.get(cue.version_id);
    const at=round(cue.at_ms),start=round(cue.start_ms);
    const duration=round(cue.at_ms+cue.end_ms-cue.start_ms)-at;
    need(at+duration<=frames&&duration>0&&start+duration<=file.frames,
      'Sound '+(i+1)+' needs a complete frame within the source and cut. Adjust its trim or export the picture on its own.');
    const fade_in=Math.min(duration,round(cue.fade_in_ms));
    const fade_out=Math.min(duration-fade_in,round(cue.fade_out_ms));
    result.push({id:numbered(cue.kind,i),src:file.key,track:i+2,video:false,at,in:start,duration,
      gain_db:gainDb(cue.level/100),fade_in,fade_out});
  }
  return result;
}

export function captionFiles(captions){
  return captions?.cues?.length?{'captions.srt':subRip(captions),'captions.vtt':webVtt(captions)}:{};
}

export function guide({rate,frames},marks,{captions=false,sound=false,extra=[],recording=false,files=[]}={}){
  return [
    '# Edit the cut in Bloodshot','',
    'This private folder includes the full original files, unused portions, embedded sound and any embedded metadata. Check permission and credits before sending any material to someone else.',
    'Keep media/ beside cut.json. Edit a copy. The original Studio project does not change.','',
    'The project uses '+frames+' frames at '+rate+' fps. Frame 0 is the start. Each duration ends just before the next frame.',
    'Inspect at least one cut, then watch the full render at speed. Check every entrance, hold, crop and sync point.',
    'A marker identifies a placement, even when the same media appears twice.','',
    ...clockInstructions(files),
    '## With the official Bloodshot CLI','',
    'Built for the project v1 format of Bloodshot 0.1.1 and 0.1.2. Confirm the format before changing versions.',
    'Use FFmpeg 8 or newer on the rendering PATH. An older ffmpeg can report that the scale filter has no reset_sar option.',
    'https://github.com/anomalyco/bloodshot/releases/tag/v0.1.2',
    'In a terminal inside this extracted folder, run these commands one at a time. Choose new output names to keep earlier renders.','',
    '    ffmpeg -version',
    '    bloodshot project validate cut.json',
    '    bloodshot project inspect cut.json --at f'+marks[0].at,
    '    bloodshot project still cut.json --at f'+marks[0].at+' -o opening.png',
    '    bloodshot project render cut.json -o review.mp4','',
    '## Pictures to check','',
    ...marks.map(m=>'* Frame '+m.at+' · '+m.id+' · '+m.src+' from frame '+m.in+' for '+m.duration+' frames'),
    '',
    '## Compare with Studio','',
    ...(recording?[]:['To return timing, preserve the studio_ marker, source assignments and shot IDs. In the original Studio cut open Edit in Bloodshot, then Compare an edited Bloodshot project. Select the edited JSON only. The review supports picture order, slips and trims on one continuous video track. Studio can keep its sound and captions at their original times. Render any effects or changed mix in Bloodshot.']),
    'Compare the view, first and last picture and total length against your Studio cut. A different decoder, rotation or variable frame rate can affect the result.',
    ...(sound?['Check levels and fades by ear. The editable tracks use frame timing. Fade shapes and final limiting can differ from the Studio mix.']:[]),
    ...(captions?['Captions are separate SRT and WebVTT files. They retain Studio times. Check them again after moving a clip.']:[]),
    ...extra,''
  ].join('\n');
}

export function assembleCut(recipe,rate,sources,captions,marker){
  const plan=cutPlan(recipe,rate);
  const shots=pictureTrack(plan,recipe,sources);
  const audio=audioTrack(plan,recipe,sources);
  const project=projectFile(plan.size,rate,sources,[...shots,...audio],shots.map(s=>s.id));
  if(marker)project.markers[marker]=0;
  const extra=[plan.exact?'Trims use the original frame grid.':
    'Some trims fall between frames. Studio rounded cumulative cut boundaries. Original millisecond trims follow.','',
    ...plan.timeline.map(row=>'* '+row.id+' · '+stamp(row.startMs)+' to '+stamp(row.endMs))];
  const files=[...sources.values()].map(({key,path,version,clock,frames})=>{
    const last=clock&&shots.some(shot=>shot.src===key&&shot.in+shot.duration===frames);
    return {path,version,...(last?{clock}:{})};
  });
  const documents={'cut.json':json(project),'Read me.md':guide(plan,shots,{sound:audio.length>0,captions,extra,files}),
    ...captionFiles(captions)};
  const audible=[...sources.values()].filter(f=>f.hasAudio).map(f=>f.key);
  return {project,documents,audible,files,
    filename:'gamebrain-bloodshot-'+rate+'fps.zip',timestamp:new Date().toISOString()};
}
