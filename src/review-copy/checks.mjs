import {createHash,randomUUID} from 'node:crypto';
import {choice,required,StudioError} from '../studio-fields.mjs';
import {findingLimits} from '../workbench-store.mjs';

export const checkSchema=`
  CREATE TABLE IF NOT EXISTS note_check (
    id TEXT PRIMARY KEY,
    note_id TEXT NOT NULL REFERENCES canvas_note(brief_id),
    task_id TEXT REFERENCES mission_task(id),
    answer_key TEXT,
    result TEXT NOT NULL CHECK(result IN ('reproduced','clear','unsure')),
    observed TEXT NOT NULL,
    finding_id TEXT UNIQUE REFERENCES workbench_finding(id),
    created_at TEXT NOT NULL,
    CHECK((task_id IS NULL)=(answer_key IS NULL)),
    CHECK(finding_id IS NULL OR result='reproduced')
  ) STRICT;
  CREATE INDEX IF NOT EXISTS checks_by_note ON note_check(note_id);
  PRAGMA user_version=270;
`;

export const results={reproduced:'I reproduced it',clear:'I couldn’t repeat it',unsure:'Still unclear'};
const idPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u;
const size=6;

// Real completed turns only. Never insert the wording of a proposal in an
// observation, or show a private specialist draft as shared advice.
const adviceSql=`SELECT t.specialist AS author,r.answer AS body,t.id AS task,t.mission_id AS mission
  FROM mission_task t JOIN mission m ON m.id=t.mission_id
  JOIN creative_discussion d ON d.project_id=m.project_id AND d.mission_id=m.id
  JOIN mission_run r ON r.task_id=t.id
  LEFT JOIN specialist_message c ON c.mission_id=m.id
  WHERE m.project_id=? AND d.subject='retest.'||? AND d.version=1
    AND r.state='completed' AND r.answer IS NOT NULL AND (c.id IS NULL OR c.shared_at IS NOT NULL)`;
const key=row=>row.task+'.'+createHash('sha256').update(JSON.stringify([row.author,row.body])).digest('hex');

export function createNoteChecks(db,write,canvas,revision,workbench){
  const lookup=db.prepare(adviceSql+' AND t.id=?');
  function original(p,id){
    const note=canvas.note(p,id);
    if(!note||!['preview','clip','web'].includes(note.source))throw new StudioError('Choose a saved game or film note in this project.',404);
    return {...note,body:note.body.slice(note.body.indexOf('\n')+1),label:revision(p,note.revision_id).label};
  }
  function advice(p,id,task,token){
    const row=lookup.get(p,id,task);
    return row&&key(row)===token?row:undefined;
  }
  function observation(id,check){
    const row=db.prepare('SELECT rowid,* FROM note_check WHERE note_id=? AND id=?').get(id,check);
    if(!row)throw new StudioError('Choose a check saved for this note.',404);
    return row;
  }
  return {
    get(p,id,{page=1,show}={}){
      const note=original(p,id);
      if(show!==undefined){
        const here=observation(id,show);
        const {before}=db.prepare('SELECT count(*) AS before FROM note_check WHERE note_id=? AND rowid>?').get(id,here.rowid);
        page=1+Math.floor(before/size);
      }
      const {count}=db.prepare('SELECT count(*) count FROM note_check WHERE note_id=?').get(id);
      const start=(page-1)*size;
      if(!Number.isSafeInteger(page)||page<1||(page>1&&start>=count))throw new StudioError('Choose a page of checks for this note.');
      const rows=db.prepare('SELECT * FROM note_check WHERE note_id=? ORDER BY rowid DESC LIMIT ? OFFSET ?').all(id,size,start);
      const methods=db.prepare(adviceSql+' ORDER BY m.rowid DESC,t.position LIMIT 12').all(p,id);
      return {note,methods:methods.map(row=>({...row,key:key(row)})),page,start,count,
        history:rows.map(row=>({...row,advice:row.task_id&&advice(p,id,row.task_id,row.answer_key)}))};
    },
    save(p,note,{id,method,result,observed}){
      if(typeof id!=='string'||!idPattern.test(id))throw new StudioError('Reopen the check before saving.');
      choice(result,results,'result');
      observed=required(observed,'What you observed',findingLimits.observed);
      const token=method==='own'?null:required(method,'Check to try',101);
      const task=token?.split('.')[0]??null;
      return write(()=>{
        original(p,note);
        const old=db.prepare('SELECT * FROM note_check WHERE id=?').get(id);
        if(old){
          if(old.note_id!==note||old.answer_key!==token||old.observed!==observed||old.result!==result)
            throw new StudioError('This check is already saved. Start another check to record a different result.',409);
          return id;
        }
        if(token!==null&&!advice(p,note,task,token))throw new StudioError('Choose a shared reply from this note’s retest plan.',409);
        db.prepare(`INSERT INTO note_check(id,note_id,task_id,answer_key,result,observed,created_at)
          VALUES(?,?,?,?,?,?,?)`).run(id,note,task,token,result,observed,new Date().toISOString());
        return id;
      });
    },
    openFinding(p,id,check,{title,expected}){
      return write(()=>{
        const note=original(p,id),row=observation(id,check);
        if(row.result!=='reproduced')throw new StudioError('Only a problem you reproduced can become a finding here.',409);
        title=required(title,'Finding title',findingLimits.title);
        expected=required(expected,'Expected result',findingLimits.expected);
        if(row.finding_id){
          const {item}=workbench.details(p,row.finding_id);
          if(item.title!==title||item.expected!==expected)throw new StudioError('This check already has a finding.',409);
          return row.finding_id;
        }
        // The viewer’s mark locates the report. It is not a frame captured
        // by the creator during this attempt.
        const finding=workbench.add(p,note.revision_id,{id:randomUUID(),title,observed:row.observed,expected,
          clipId:note.clip_id||undefined},null);
        db.prepare('UPDATE note_check SET finding_id=? WHERE id=?').run(finding,check);
        return finding;
      });
    },
    forFinding(p,id){
      return db.prepare(`SELECT c.id,c.note_id,n.position_ms FROM note_check c
        JOIN canvas_note n ON n.brief_id=c.note_id JOIN revision v ON v.id=n.revision_id
        JOIN workbench_finding f ON f.id=c.finding_id AND f.revision_id=v.id
        WHERE v.project_id=? AND f.id=?`).get(p,id);
    }
  };
}
