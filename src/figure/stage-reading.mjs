import {StudioError} from '../studio-fields.mjs';
import {auditionLine,deliverySettings} from '../voice-direction.mjs';
import {isLocalVoice} from '../voice-runner.mjs';
import {boardDialogue} from '../screenplay/dialogue.mjs';
import {linkedBoard} from './stage-board.mjs';
import {revisionId} from './branch-rules.mjs';
import {voiceBatch} from './voice-batch.mjs';
import {lineLimit,speakerSlots} from './stage-voice.mjs';

const changed=()=>new StudioError('Return to this saved Film stage and check the cast and lines.',409);
function requireLine(ok){
  if(!ok)throw changed();
}
export function createSceneReads(tools){
  const {db}=tools;
  function session(p,{dialogue},history){
    const {scene,take,parts,lines}=dialogue;
    requireLine(revisionId(scene)&&revisionId(take)&&Array.isArray(lines)&&lines.length>=1&&lines.length<=2*lineLimit);
    const shot=db.prepare(`SELECT s.partner FROM performance_scene s JOIN figure_take t ON t.id=s.take
      WHERE s.id=? AND t.id=? AND t.project_id=?`).get(scene,take,p);
    requireLine(shot);
    const board=lines.some(line=>line?.cue)&&linkedBoard(db,p,scene);
    const script=board&&boardDialogue(db,p,board);
    const count={a:0,b:0};
    const used=new Set();
    return lines.map((line,i)=>{
      requireLine(line&&typeof line.role==='string'&&Object.hasOwn(count,line.role)&&
        Object.keys(line).length===(line.cue?3:2)&&typeof line.text==='string'&&line.text.isWellFormed());
      const {role,cue,text}=line;
      const key=speakerSlots(role)[count[role]++];
      requireLine(key&&(role==='a'||shot.partner));
      const {voice,delivery}=parts[role]??{};
      requireLine(isLocalVoice(voice));
      deliverySettings(delivery,voice.provider);
      const scriptText=auditionLine(text);
      requireLine(scriptText===text);
      if(cue){
        const approved=script&&script.lines.find(row=>row.cue===cue);
        if(history&&script?.current===false)history.stale=true;
        else if(!script?.current||!approved?.canRead||approved.text!==text||used.has(cue))
          throw new StudioError('Check the selected lines against the current screenplay and board.',409);
        used.add(cue);
      }
      const who=role.toUpperCase(),title='Voice '+who+' · line '+(i+1);
      return {key,who,voiceTake:{...voice,title,script:scriptText,delivery}};
    });
  }
  const describe=({dialogue})=>({title:'Film stage · '+dialogue.lines.length+(dialogue.lines.length===1?' line':' lines'),
    goal:'Record the selected dialogue with local voices. Listen in Film stage and choose which lines to place.'});
  const batch=voiceBatch(tools,{session,describe,target:r=>r?.dialogue,changed});
  function review(p,record,id,listenOnly=false){
    const history=listenOnly?{stale:false}:null;
    const {linked,...info}=batch.review(p,record,id,history);
    return {...info,...history};
  }
  function recent(p,record){
    return db.prepare(`SELECT m.id,m.state,m.title,
      t.input ->> '$.voiceAudition.dialogue.lines[0].text' AS opening FROM mission m
      JOIN mission_task t ON t.mission_id=m.id AND t.position=1
      WHERE m.project_id=? AND t.input ->> '$.voiceAudition.dialogue.scene'=? AND
      t.input ->> '$.voiceAudition.dialogue.take'=? ORDER BY m.rowid DESC LIMIT 12`).all(p,record.id,record.take);
  }
  return {...batch,review,recent};
}
