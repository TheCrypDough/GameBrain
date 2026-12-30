import {StudioError} from '../studio-fields.mjs';
import {auditionLine,lineLimit,scriptHash} from '../voice-direction.mjs';
import {dialogueCues} from './format.mjs';
import {readScriptSelection,scriptHref,shotPath} from './shots.mjs';

export function scriptReading(db,p,path,history=false){
  const pin=readScriptSelection(db,p,path,history);
  const {revision,key,start,end}=pin;
  const {body}=db.prepare('SELECT body FROM screenplay_scene WHERE revision=? AND key=?').get(revision,key);
  const cue=dialogueCues(body).find(v=>v.start===start&&v.end===end);
  if(!cue||!cue.name||cue.name.length>80||cue.text!==pin.excerpt)
    throw new StudioError('Choose a complete spoken line with a character name of up to 80 characters.',409);
  return {name:cue.name,line:auditionLine(cue.text),scriptCue:path,
    script:{current:pin.current,version:pin.version,link:scriptHref('/studio/projects/'+p,pin)}};
}

// Lines and production IDs live in Studio only. Stage plans and movie
// requests keep the ordinary Library pin, never this private cue sheet.
export function boardDialogue(db,p,board,reading=null){
  const path=shotPath(db,p,board);
  if(!path)return null;
  const pin=readScriptSelection(db,p,path,true);
  const {decision,key,revision,start,end,current}=pin;
  if(!current)return {board,current:false,lines:[]};
  const {body}=db.prepare('SELECT body FROM screenplay_scene WHERE revision=? AND key=?').get(revision,key);
  const lines=dialogueCues(body).filter(v=>v.at>=start&&v.end<=end).map(v=>({
    name:v.name,text:v.text,cue:['script',decision,key,v.start,v.end].join('.'),
    canRead:v.name.length<=80&&v.text.length<=lineLimit&&!v.text.includes('[['),takes:[]
  }));
  if(lines.length){
    const byCue=new Map(lines.map(line=>[line.cue,line]));
    const readings=db.prepare(`WITH takes AS (
      SELECT m.id AS mission,t.position,j.id AS job,l.version_id AS pin,
        t.input->>'$.voiceAudition.scriptCue' AS cue,
        t.input->>'$.voiceAudition.character' AS speaker,
        t.input->>'$.voiceAudition.line' AS line,
        j.result->>'$.scriptSha256' AS hash,j.result->>'$.audio.sha256' AS audio,
        j.result->>'$.voice.name' AS voice,j.result->>'$.playbackMs' AS ms,j.result->>'$.delivery.pace' AS pace,
        row_number() OVER (PARTITION BY t.input->>'$.voiceAudition.scriptCue' ORDER BY m.rowid DESC,t.position) AS rank
      FROM mission m JOIN mission_task t ON t.mission_id=m.id
      JOIN mission_run r ON r.task_id=t.id AND r.state='completed'
      JOIN local_job j ON j.task_id=t.id AND j.id=r.delivery_id AND j.status='completed'
      LEFT JOIN library_render h ON h.render_id=j.id
      LEFT JOIN project_library_version l ON l.version_id=h.version_id AND l.project_id=m.project_id
      WHERE m.project_id=? AND t.position IN (3,4) AND j.provider='voice' AND j.action='render'
        AND t.input->>'$.voiceAudition.scriptCue' IN (${lines.map(()=>'?').join(',')})
    ) SELECT * FROM takes WHERE rank<=8 OR job=? ORDER BY rank`).all(p,...byCue.keys(),reading);
    for(const r of readings){
      const entry=byCue.get(r.cue);
      if(!entry||entry.text!==r.line||entry.name!==r.speaker||scriptHash(r.line)!==r.hash||!r.audio)continue;
      entry.takes.push({mission:r.mission,job:r.job,pin:r.pin,pick:r.position===3?'A':'B',ms:r.ms,voice:r.voice,pace:r.pace});
    }
  }
  return {board,current,lines};
}

// A single line can occur in several shot boards. Follow the exact
// decision and range, including the speaker. Repeated words are distinct.
export function speechStages(db,p,path){
  const {decision,key,revision,start,end,current}=readScriptSelection(db,p,path,true);
  if(!current)return [];
  const {body}=db.prepare('SELECT body FROM screenplay_scene WHERE revision=? AND key=?').get(revision,key);
  const cue=dialogueCues(body).find(c=>c.start===start&&c.end===end);
  if(!cue)return [];
  return db.prepare(`SELECT b.board,v.take,v.id,v.number,
      coalesce(json_extract(v.settings,'$.title'),json_extract(s.content,'$.title')) AS title
    FROM screenplay_board b JOIN storyboard d ON d.id=b.board AND d.project_id=?
    JOIN storyboard_version s ON s.storyboard_id=b.board AND s.version=1
    JOIN performance_board r ON r.board=b.board JOIN performance_scene v ON v.id=r.scene
    JOIN figure_take t ON t.id=v.take AND t.project_id=d.project_id
    WHERE b.decision=? AND b.scene=? AND b.revision=? AND b.start<=? AND b.end>=?
    ORDER BY v.rowid DESC LIMIT 12`).all(p,decision,key,revision,cue.at,end);
}
