import {labelWindows} from './labels.mjs';
import { webVtt } from '../captions.mjs';
import { streamLibraryZip } from '../library-zip.mjs';
import { StudioError } from '../studio-fields.mjs';
import { captionRows } from './timeline.mjs';

const ext={'video/mp4':'mp4','video/webm':'webm','audio/mpeg':'mp3','audio/wav':'wav'};
const name=(key,file)=>'media/'+key+'.'+ext[file.preview];
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function lanes({edit,receipt}){
  const {plan:p}=edit;
  const tracks={picture:[],inset:[],voice:[],bed:[]};
  function put(lane,role,start,first,duration) {
    const av=receipt.tracks[role];
    if(!av||lane==='voice'&&!av.audio)return;
    const skip=Math.max(0,-first);
    const n=Math.min(duration,Math.round(av.seconds*p.fps)-first);
    if(n<=skip)return;
    const prior=tracks[lane].at(-1);
    if(prior?.role===role&&prior.end===start+skip&&prior.out===first+skip){
      prior.end=start+n;
      prior.out=first+n;
    }else tracks[lane].push({role,start:start+skip,end:start+n,in:first+skip,out:first+n});
  }
  for(const c of edit.clips){
    const n=c.end-c.start;
    put('picture',c.source==='main'?'main':'screen',c.dest,c.videoStart,n);
    if(c.source==='pip')put('inset','main',c.dest,c.start,n);
    if(!c.muted)put('voice',p.mic?'mic':'main',c.dest,c.voiceStart,n);
    if(p.bedGain)put('bed','bed',c.dest,c.start+p.bedOffset,n);
  }
  return tracks;
}
// XMEML 5 cut points use frame counts on the sequence clock. Include source
// timecode zero so a relink doesn't silently move every cut to a reel start.
function xml({title,fps,length,sources,tracks,width,height}){
  const rate=`<rate><timebase>${fps}</timebase><ntsc>FALSE</ntsc></rate>`;
  const zero=`<timecode>${rate}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>`;
  const seen=new Set();
  let index=0;
  function file(role){
    const v=sources.find(s=>s.role===role);
    const id='file-'+role;
    if(seen.has(role))return `<file id="${id}"/>`;
    seen.add(role);
    const media=(v.video?'<video/>':'')+(v.audio?'<audio/>':'');
    return `<file id="${id}"><pathurl>${v.path}</pathurl><name>${v.path.slice(6)}</name>${rate}<duration>${v.frames}</duration>${zero}<media>${media}</media></file>`;
  }
  function track(clips,type) {
    if(!clips.length)return '';
    return '<track>'+clips.map(c=>`<clipitem id="clip-${++index}">${file(c.role)}<name>${c.role}</name>${rate}<duration>${c.end-c.start}</duration><start>${c.start}</start><end>${c.end}</end><in>${c.in}</in><out>${c.out}</out><sourcetrack><mediatype>${type}</mediatype><trackindex>1</trackindex></sourcetrack></clipitem>`).join('\n')+'</track>';
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<xmeml version="5"><sequence id="recording-1"><name>${escape(title)}</name><duration>${length}</duration>${rate}
<media><video><format><samplecharacteristics>${rate}<width>${width}</width><height>${height}</height><pixelaspectratio>square</pixelaspectratio></samplecharacteristics></format>
${track(tracks.picture,'video')}${track(tracks.inset,'video')}</video>
<audio>${track(tracks.voice,'audio')}${track(tracks.bed,'audio')}</audio></media>${zero}</sequence></xmeml>
`;
}
export function assembly(saved) {
  const {sources,receipt,edit,version}=saved;
  const {main,screen,mic,bed,ranges,words,...settings}=edit.plan;
  const tracks=['main','screen','mic','bed'].filter(key=>sources[key]).map(key=>[key,sources[key]]);
  const files=tracks.map(([key,version])=>({path:name(key,version),version}));
  const manifest={format:'gamebrain.recording.v1',version,title:settings.title,length:edit.length,fps:settings.fps,
    ...(settings.labels&&{onScreen:labelWindows(edit).flatMap(({first,start,end},index)=>
      first===null?[]:[{index,start,end}])}),
    frameRule:'First frame included, end boundary excluded. Source time is measured from frame zero.',
    width:receipt.width,height:receipt.height,settings,decisions:ranges,words,flags:edit.risks,tracks:lanes(saved),
    sources:tracks.map(([role,v])=>({
      role,path:name(role,v),sha256:v.sha256,bytes:v.size,credit:v.credit,rights:v.rights,
      frames:Math.round(receipt.tracks[role].seconds*settings.fps),video:v.preview.startsWith('video/'),audio:receipt.tracks[role].audio
    }))};
  const documents={'timeline.xml':xml(manifest),'decisions.json':JSON.stringify(manifest,null,2)+'\n',
    'Read me.txt':'Private edit sources. Check all labels, original credits, embedded metadata and transcript before sharing.\n'+
      'Import timeline.xml as a Final Cut Pro 7 XML assembly. If asked to relink, select the media folder.\n'+
      'Compare it to the Studio render. Relink on the sequence clock. Check rate conversions, channel routing, levels, framing and inset placement in the destination editor.\n'+
      (settings.labels?'The original XML clips have no on-screen labels. Use settings.labels and the zero-based onScreen indices and edit frames in decisions.json to reapply them. Check spelling before sharing.\n':'')+
      (settings.micChannel?'For speech, route the '+settings.micChannel+' input to both outputs in your editor. The XML uses the original channels. Leave the separate stereo bed as recorded.\n':'')+
      'The XML carries picture and sound cuts. The JSON keeps the original words, reasons, gains, offsets and source hashes. Captions omit partially cut or silenced words.\n'};
  const cues=captionRows(edit);
  if(cues.length)documents['captions.vtt']=webVtt({cues});
  return {filename:'gamebrain-recording-v'+version+'.zip',timestamp:saved.saved,files,documents};
}
export async function downloadEdit(response,libraryFiles,edits,projectId,id,stamp,check) {
  if(!libraryFiles)throw new StudioError('Open this edit on the Studio host with its Library.',409);
  const saved=edits.ready(projectId,id,stamp);
  if(!saved.receipt)throw new StudioError('Render the edit once to check every source.',409);
  for(const file of Object.values(saved.sources))await libraryFiles.verify(file);
  return streamLibraryZip(response,libraryFiles,{...assembly(saved),recheck(){
    check();
    edits.ready(projectId,id,stamp);
  }});
}
