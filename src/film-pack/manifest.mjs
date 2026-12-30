import {StudioError} from '../studio-fields.mjs';
import {captionTextLimit,parseCaptions} from '../captions.mjs';
import {maxCues} from '../game-cinematics.mjs';
import {isGameEvent} from '../cinematic-player.mjs';
import {returnAnchors,returnSounds} from '../transition-cues.mjs';
import {webBuildFingerprint} from '../web-build.mjs';

const invalid=()=>new StudioError('Open the saved game with its original scenes, captions and return cues.',409);
function check(ok){if(!ok)throw invalid();}

function cleanReturn(cue){
  const {kind,label,anchor,sound}=cue;
  check(typeof label==='string'&&label.trim()&&label.length<=120&&label.isWellFormed()&&!/\p{Cc}/u.test(label));
  if(kind==='landmark'&&returnAnchors.includes(anchor))return {kind,label,anchor};
  check(kind==='sound'&&typeof sound==='string'&&Object.hasOwn(returnSounds,sound));
  return {kind,label,sound,file:'return-'+sound+'.wav'};
}

// Studio writes escaped, plain-text WebVTT. Decode one layer and require
// round-trip equality with the saved track, even when a line contains &lt;.
async function captionLines(webBuilds,build,file,language){
  check(file.bytes<=captionTextLimit*6+128);
  const chunks=[];
  for await(const part of webBuilds.archiveChunks(build,file))chunks.push(part);
  try{
    const text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
    const cues=text.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
    const track=parseCaptions({label:'Captions',language,cues});
    check(track.sha256===file.sha256&&track.language===language);
    return track.cues.map(({start,end,text})=>({startMs:start,endMs:end,text}));
  }catch{throw invalid();}
}

// The source can be an imported game. Never evaluate or copy its HTML,
// scripts, other files, metadata, Library paths or production records.
export async function savedFilms(store,project,id,webBuilds,recheck){
  const {build}=store.revisionWebBuild(project,id);
  const cut=build.cinematic;
  check(Array.isArray(cut?.cues)&&cut.cues.length>0&&cut.cues.length<=maxCues);
  const original=store.revisionWebBuild(project,cut.revisionId);
  check(webBuildFingerprint(original.build)===cut.fingerprint);
  const files=new Map(build.files.map(f=>[f.path,f]));
  check(files.size===build.files.length);
  const events=[],used=new Set(),assets=new Map(),tracks=new Map();
  const checkFile=(name,hash)=>{
    const file=files.get('gb-cinematics/'+name);
    check(file&&file.bytes>0&&file.sha256===hash);
    assets.set(name,file);
    return file;
  };
  for(const row of cut.cues){
    const {event,file,sha256,scene,returnCue}=row;
    check(isGameEvent(event)&&!used.has(event)&&typeof file==='string'&&/^clip-([1-9]|1[0-2])\.(mp4|webm)$/u.test(file));
    used.add(event);
    checkFile(file,sha256);
    const record={event,file,sha256};
    if(scene?.captions){
      const track=scene.captions;
      check(track.file===file.replace(/\.[^.]+$/u,'.vtt'));
      const source=checkFile(track.file,track.sha256);
      if(!tracks.has(track.file)){
        recheck();
        const lines=await captionLines(webBuilds,build,source,track.language);
        tracks.set(track.file,{file:track.file,sha256:track.sha256,language:track.language,lines});
      }
      record.captions=tracks.get(track.file);
      check(record.captions.language===track.language);
    }
    if(returnCue)record.returnCue=cleanReturn(returnCue);
    events.push(record);
  }
  // Verify the complete selection before starting a response. The stream
  // verifies each asset again as it is read and closes on cancellation.
  recheck();
  await webBuilds.verify({...build,files:[...assets.values()]});
  recheck();
  return {events,assets,timestamp:store.revision(project,id).created_at,
    chunks:asset=>webBuilds.archiveChunks(build,asset)};
}
