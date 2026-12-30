import {captionText,captionTextLimit} from '../captions.mjs';
import {fps} from './stage.mjs';
import {scriptReading} from '../screenplay/dialogue.mjs';
import {scriptHash} from '../voice-direction.mjs';
import {StudioError} from '../studio-fields.mjs';

// A camera change is not necessarily a cut in the dialogue. Only join
// consecutive spans of the same original movie at the exact boundary.
function sourceRanges(clips){
  const ranges=[];
  let at=0;
  for(const {version_id:version,start_ms:start,end_ms:end} of clips){
    const last=ranges.at(-1);
    if(last&&last.version===version&&last.end===start)last.end=end;
    else ranges.push({version,start,end,at});
    at+=end-start;
  }
  return ranges;
}

const clock=frame=>Math.round(frame*1000/fps);
export function spokenCues(clips,scenes,read){
  const cues=[];
  const manual=new Set();
  let partial=0,unrelated=0,found=false;
  for(const range of sourceRanges(clips)){
    const scene=scenes.get(range.version);
    if(!scene){unrelated++;continue;}
    for(const v of Object.values(scene.sound??{})){
      if(!v.volume)continue;
      const start=clock(v.at);
      const limit=Math.min(clock(scene.frames),clock(v.at+(v.length||576)));
      if(start>=range.end||limit<=range.start||limit<=start)continue;
      const recorded=read(v.version);
      if(!recorded){manual.add(v);found=true;continue;}
      const end=start+recorded.ms-clock(v.trim);
      if(end<=range.start||end<=start)continue;
      found=true;
      if(!recorded.text){manual.add(v);continue;}
      if(v.trim||end>limit||start<range.start||end>range.end){
        partial++;
        continue;
      }
      const offset=range.at-range.start;
      cues.push({start:offset+start,end:offset+end,text:recorded.text});
    }
  }
  if(!found)return null;
  cues.sort((a,b)=>a.start-b.start);
  const text=captionText(cues);
  const full=text.length>captionTextLimit;
  return {text:full?'':text,full,count:cues.length,manual:manual.size,partial,unrelated};
}

// Only measured Studio dialogue has a verified transcript. A matching
// filename, voice, phrase or recording in another project isn't enough.
function recordedLine(db,project,row){
  if(!row)return;
  const {text,ms,hash,position}=row;
  if(!Number.isSafeInteger(ms)||ms<=0||typeof text!=='string'||!text.trim()||
     /-->|\r|\n[ \t]*\n|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)||scriptHash(text)!==hash)return;
  const audition=JSON.parse(row.audition);
  const line=audition.dialogue?.lines[position-1];
  if(audition.dialogue&&line?.text!==text)return;
  const cue=line?.cue??audition.scriptCue;
  if(cue){
    try{
      const source=scriptReading(db,project,cue,true);
      if(!source.script.current||source.line!==text)return {ms};
    }catch(e){
      if(e instanceof StudioError)return {ms};
      throw e;
    }
  }
  return {text,ms};
}

export function filmedDialogue(db,project,clips,saved){
  const scenes=new Map();
  const movies=db.prepare(`SELECT s.version_id AS version,s.settings->'$.sound' AS sound,s.report->>'$.frames' AS frames
    FROM performance_scene s JOIN figure_take t ON t.id=s.take
    JOIN project_library_version p ON p.project_id=t.project_id AND p.version_id=s.version_id
    WHERE t.project_id=? AND s.version_id=?`);
  for(const version of new Set(clips.map(clip=>clip.version_id))){
    const movie=movies.get(project,version);
    if(movie)scenes.set(version,{sound:JSON.parse(movie.sound),frames:movie.frames});
  }
  if(!scenes.size)return null;
  const recorded=db.prepare(`SELECT j.input->>'$.voiceTake.script' AS text,t.position,
    t.input->'$.voiceAudition' AS audition,j.result->>'$.playbackMs' AS ms,j.result->>'$.scriptSha256' AS hash
    FROM library_render h JOIN library_version v ON v.id=h.version_id
    JOIN local_job j ON j.id=h.render_id AND j.result->>'$.audio.sha256'=v.sha256
    JOIN mission_task t ON t.id=j.task_id JOIN mission m ON m.id=t.mission_id
    JOIN mission_run r ON r.task_id=t.id AND r.delivery_id=j.id AND r.state='completed'
    JOIN project_library_version p ON p.project_id=m.project_id AND p.version_id=v.id
    WHERE m.project_id=? AND h.version_id=? AND j.status='completed' AND j.action='render' AND j.provider='voice'
      AND j.result->>'$.voice.provider' IN ('kokoro','espeak') AND json_type(t.input,'$.voiceAudition')='object'`);
  const seen=new Map();
  const draft=spokenCues(clips,scenes,version=>{
    if(!seen.has(version))seen.set(version,recordedLine(db,project,recorded.get(project,version)));
    return seen.get(version);
  });
  if(!draft)return null;
  const key=scriptHash(JSON.stringify([project,clips.map(c=>[c.id,c.version_id,c.sha256,c.start_ms,c.end_ms]),saved,draft]));
  return {...draft,key};
}
