import {StudioError} from '../studio-fields.mjs';
import {auditionLine,deliverySettings} from '../voice-direction.mjs';
import {isLocalVoice} from '../voice-runner.mjs';
import {voiceBatch} from '../figure/voice-batch.mjs';
import {revisionId} from '../figure/branch-rules.mjs';
import {linesPerRead,maxParts,spanFor} from './reading-lines.mjs';

const changed=()=>new StudioError('Choose the lines and voices from the same saved chapter.',409);
const requireValue=value=>{if(!value)throw changed();};

// A writing rehearsal can use an earlier draft. It establishes no approval
// for an adaptation. Never resolve the current chapter in place of this one.
export function createNarrations(tools){
  const {db}=tools;
  function session(p,{narration}){
    const {revision,lines,parts}=narration;
    requireValue(revisionId(revision)&&Array.isArray(lines)&&lines.length>=1&&lines.length<=linesPerRead&&
      Array.isArray(parts)&&parts.length>=1&&parts.length<=maxParts);
    const row=db.prepare('SELECT body,version FROM chapter_version WHERE project_id=? AND id=?').get(p,revision);
    requireValue(row);
    const used=new Set();
    let previous;
    const sequence=lines.map((range,i)=>{
      requireValue(Array.isArray(range)&&range.length===3);
      const [from,to,role]=range;
      const exact=spanFor(row.body,from,to);
      requireValue(exact&&exact[0]===from&&exact[1]===to&&Number.isInteger(role)&&role>=0&&role<parts.length);
      requireValue(i===0||previous<=from&&!row.body.slice(previous,from).trim());
      previous=to;
      const {name:who,voice,delivery}=parts[role];
      requireValue(isLocalVoice(voice)&&typeof who==='string'&&who.length>=1&&who.length<=40&&
        who===who.trim()&&who.isWellFormed()&&!/\p{Cc}/u.test(who));
      deliverySettings(delivery,voice.provider);
      used.add(role);
      const script=auditionLine(row.body.slice(from,to));
      const title=who+' · Draft '+row.version+' · Line '+(i+1);
      return {key:from+'-'+to,who,voiceTake:{...voice,title,script,delivery}};
    });
    requireValue(used.size===parts.length);
    return sequence;
  }
  const describe=({narration:{lines}})=>({title:'Read aloud · '+lines.length+(lines.length===1?' line':' lines'),
    goal:'Read the selected words of a private manuscript with local voices. Keep wording, author decisions and adaptations unchanged.'});
  const batch=voiceBatch(tools,{session,describe,target:r=>r?.narration,changed,
    matches:(chapter,request)=>chapter.id===request.revision});
  function review(p,chapter,id){
    const {linked,readings,...info}=batch.review(p,chapter,id);
    const parts=linked.parts.map(({name,voice,delivery})=>({name,id:voice.provider+':'+voice.id,pace:delivery.pace}));
    return {...info,readings,parts,lines:linked.lines};
  }
  function recent(p,chapter){
    return db.prepare(`SELECT m.id,m.state,m.title,t.input ->> '$.voiceTake.script' AS opening FROM mission m
      JOIN mission_task t ON t.mission_id=m.id AND t.position=1
      WHERE m.project_id=? AND t.input ->> '$.voiceAudition.narration.revision'=? ORDER BY m.rowid DESC LIMIT 24`)
      .all(p,chapter.id).map(r=>({...r,opening:[...r.opening].slice(0,60).join('')}));
  }
  // Find alternate performances by occurrence, even when two lines have
  // identical words. Resolve each original mission again at download time.
  function matches(p,chapter,range){
    const found=/^(\d{1,5})-(\d{1,5})$/u.exec(range);
    const span=found&&spanFor(chapter.body,Number(found[1]),Number(found[2]));
    requireValue(span&&span.join('-')===range);
    const rows=db.prepare(`WITH lines AS (
      SELECT m.id, m.rowid AS sequence, t.position AS slot, j.id AS job,
        t.input -> '$.voiceAudition.narration.lines' -> (t.position-1) AS bounds,
        t.input -> '$.voiceAudition.narration.parts' AS parts,
        t.input ->> '$.voiceTake.name' AS voice, t.input ->> '$.voiceTake.delivery.pace' AS pace,
        (t.input ->> '$.voiceTake.provider')||':'||(t.input ->> '$.voiceTake.id') AS part,
        j.result ->> '$.playbackMs' AS ms
      FROM mission m JOIN mission_task t ON t.mission_id=m.id
        JOIN mission_run r ON r.task_id=t.id AND r.state='completed'
        JOIN local_job j ON j.task_id=t.id AND j.id=r.delivery_id AND j.status='completed' AND j.provider='voice'
      WHERE m.project_id=? AND t.input ->> '$.voiceAudition.narration.revision'=?
    ) SELECT id,slot,job,voice,pace,part,ms,
      parts -> (bounds ->> 2) ->> 'name' AS who, bounds ->> 0 AS a, bounds ->> 1 AS b
      FROM lines WHERE bounds ->> 0 >= ? AND bounds ->> 1 <= ? ORDER BY sequence DESC,slot`)
      .iterate(p,chapter.id,...span);
    const groups=new Map();
    for(const {a,b,...record} of rows){
      const key=a+'-'+b;
      if(!groups.has(key))groups.set(key,[]);
      const list=groups.get(key);
      if(list.length<16)list.push(record);
    }
    return Object.fromEntries(groups);
  }
  function combine(p,chapter,choices){
    requireValue(Array.isArray(choices)&&choices.length>0&&choices.length<=240);
    const saved=new Map();
    let prior;
    return choices.map(pick=>{
      requireValue(Array.isArray(pick)&&pick.length===3);
      const [id,slot,job]=pick;
      requireValue(revisionId(id)&&Number.isInteger(slot)&&slot>0&&slot<=linesPerRead&&typeof job==='string');
      if(!saved.has(id))saved.set(id,review(p,chapter,id));
      const {readings,lines}=saved.get(id);
      const item=readings[slot-1];
      requireValue(item?.job===job);
      const [a,b]=lines[slot-1];
      requireValue(prior===undefined||prior<=a&&!chapter.body.slice(prior,a).trim());
      prior=b;
      return item;
    });
  }
  return {...batch,review,recent,matches,combine};
}
