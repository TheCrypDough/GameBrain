import {StudioError} from '../studio-fields.mjs';
import {deliver} from '../bloodshot/delivery.mjs';
import {presenterBox} from './labels.mjs';
import {lanes} from './exchange.mjs';
import {captionRows} from './timeline.mjs';
import {captionFiles,gainDb,guide,numbered,projectFile,sourceList} from '../bloodshot/project.mjs';

function exportOptions(saved,sound,include){
  if(!saved.output?.pinned||!saved.receipt)
    throw new StudioError('Render and pin this version before exporting it.',409);
  const {plan}=saved.edit;
  if(!['separate','mix'].includes(sound)||plan.micChannel&&sound!=='mix')
    throw new StudioError('Keep the Studio mix when using one side of the microphone.');
  const cues=include?captionRows(saved.edit):[];
  if(include&&!cues.length)throw new StudioError('There are no complete spoken lines to include.');
  return {mix:sound==='mix',captions:include?{cues}:null};
}

// Keep camera, screen and sound on the same clock used by the XML and
// recording editor. Detach the mic even if it came from the main movie.
// A chosen stereo side must never be silently replaced with both inputs.
export function recordingProject(saved,sound,include){
  const {edit:{length:frames,plan},receipt}=saved;
  const {mix,captions}=exportOptions(saved,sound,include);
  const {picture,inset,voice,bed}=lanes(saved);
  if(picture.reduce((n,c)=>n+c.end-c.start,0)!==frames)
    throw new StudioError('The recordings do not cover every picture frame. Check the edit and source lengths.',409);
  const parts=mix?[[{role:'mix',start:0,in:0,end:frames}],[]]:[voice,bed];
  const tracks=[picture,inset,...parts];
  const item=role=>role==='mix'?saved.output:saved.sources[role];
  const sources=sourceList(tracks.flat().map(c=>item(c.role)));
  const box=presenterBox(plan.format);
  const names=['picture','presenter',mix?'mix':'speech','bed'];
  const clips=tracks.flatMap((rows,track)=>rows.map((row,i)=>{
    const file=sources.get(item(row.role).id),duration=row.end-row.start;
    const entry={id:numbered(names[track],i),src:file.key,track,at:row.start,in:row.in,duration};
    if(track<2)return {...entry,audio:false,fit:'contain',...(track===1&&{rect:[box.x,box.y,box.width,box.height]})};
    return {...entry,video:false,gain_db:mix?0:gainDb((track===2?plan.micGain:plan.bedGain)/100)};
  }));
  const marks=clips.filter(c=>c.track<2);
  const rate=plan.fps;
  const project=projectFile([receipt.width,receipt.height],rate,sources,clips,marks.map(c=>c.id));
  const extra=[
    '## Recording tracks','',
    'Track 0 carries full-size pictures. Track 1 holds the presenter during a screen inset. Camera sound is detached.',
    mix?'Track 2 plays the sound of your complete Studio render. That movie is included as a source. Its picture stays off.':
      'Track 2 carries audible speech. Track 3 carries the bed. Gaps are intentional. Unused tracks are absent.',
    ...(inset.length?['Check that the presenter sits in the lower right. Portrait and mixed aspect footage can fit differently.']:[]),
    ...(receipt.labels?['The picture tracks use clean sources. Recreate on-screen labels separately. The Studio render keeps them.']:[]),
    'This is a recording assembly. Finish the edit in Bloodshot. Keep Studio’s original version for comparison.'
  ];
  const documents={'cut.json':JSON.stringify(project,null,2)+'\n',...captionFiles(captions),
    'Read me.md':guide({rate,frames},marks,{sound:tracks[2].length+tracks[3].length>0,captions,extra,recording:true})};
  const files=[...sources.values()].map(({path,version})=>({path,version}));
  return {project,files,documents,filename:'gamebrain-recording-v'+saved.version+'-bloodshot.zip',timestamp:saved.saved};
}

export async function downloadRecording(response,libraryFiles,edits,p,id,fields,check,printer,details){
  const {stamp,sound,captions}=fields;
  if(!libraryFiles)throw new StudioError('Open the Studio host with its Library.',409);
  if(captions!==undefined&&captions!=='include')throw new StudioError('Check the caption choice.');
  check();
  const saved=edits.ready(p,id,stamp);
  const kit=recordingProject(saved,sound,captions==='include');
  for(const {version} of kit.files){
    check();
    await libraryFiles.verify(version);
  }
  return deliver(response,libraryFiles,kit,fields,()=>{
    check();
    const current=edits.ready(p,id,stamp);
    if(!current.output?.pinned||current.output.id!==saved.output.id)
      throw new StudioError('Reopen the saved recording and check the render.',409);
  },printer,details,p,{kind:'recording',id,stamp,sound});
}
