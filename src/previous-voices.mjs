import {isLocalVoice,voiceProviders} from './voice-runner.mjs';

// Reuse a performance setting, never an earlier script, authority or asset.
// Limit the list to successful local reads with a measured delivery. Book,
// game and film can have different lines for a character with the same name.
export function previousVoices(db,project){
  const rows=db.prepare(`SELECT j.id AS job, j.result -> '$.voice' AS voice,
      j.result ->> '$.delivery.pace' AS pace, j.result ->> '$.playbackMs' AS ms,
      j.result ->> '$.title' AS title,
      t.input ->> '$.voiceAudition.character' AS character,
      t.input ->> '$.voiceAudition.dialogue.scene' AS stage,
      t.input -> '$.voiceAudition.dialogue.lines' -> (t.position-1) ->> 'role' AS slot,
      t.input ->> '$.voiceAudition.narration.revision' AS book,
      t.input ->> '$.voiceAudition.meeting.slot' AS meeting,
      t.input ->> '$.voiceAudition.ensemble.level' AS quest
    FROM mission m JOIN mission_task t ON t.mission_id=m.id
    JOIN mission_run r ON r.task_id=t.id AND r.state='completed'
    JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id AND j.status='completed'
    WHERE m.project_id=? AND j.provider='voice' AND j.action='render'
      AND j.result ->> '$.voice.provider' IN ('kokoro','espeak')
      AND j.result ->> '$.audio.type'='audio/mpeg' AND j.result ->> '$.audio.sha256' IS NOT NULL
      AND j.result ->> '$.delivery.pace' IN ('measured','steady','urgent')
    ORDER BY m.rowid DESC,t.position`).iterate(project);
  const actor=db.prepare(`SELECT f.name FROM performance_scene s JOIN figure_take f
    ON f.id=CASE WHEN ?='a' THEN s.take ELSE s.partner END WHERE f.project_id=? AND s.id=?`);
  const used=new Set(),offers=[];
  for(const {voice:json,job,title,character,stage,slot,book,meeting,quest,pace,ms} of rows){
    const voice=JSON.parse(json);
    if(!isLocalVoice(voice)||!Number.isSafeInteger(ms)||ms<=0)continue;
    const kind=book?'Manuscript':stage?'Film stage':quest?'Quest':meeting!=null?'Playable film':'Audition';
    const name=stage?actor.get(slot,project,stage)?.name:
      book?title?.replace(/ · Draft \d+ · Line \d+$/u,''):
      quest||meeting!=null?title?.replace(/ · [^·]+$/u,''):character;
    if(!name)continue;
    const id=voice.provider+':'+voice.id;
    const key=JSON.stringify([kind,name,id,pace]);
    if(used.has(key))continue;
    used.add(key);
    offers.push({name,kind,id,pace,job,ms,voice:voice.name,provider:voiceProviders[voice.provider]});
    if(offers.length===128)break;
  }
  return offers;
}
