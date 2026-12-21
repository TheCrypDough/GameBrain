import {createHash,randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {cleanPackage} from './feedback.mjs';

export const feedbackSchema=`
  CREATE TABLE IF NOT EXISTS cover_feedback (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    trial TEXT NOT NULL REFERENCES cover_trial(id), version INTEGER NOT NULL CHECK(version>0),
    parent TEXT REFERENCES cover_feedback(id), record TEXT NOT NULL CHECK(json_valid(record)),
    source TEXT NOT NULL, seal TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(trial,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS cover_feedback_source ON cover_feedback(trial,source,version);
  PRAGMA user_version=156;
`;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const changed=()=>new StudioError('The saved feedback no longer matches this comparison.',409);
export class NewerReview extends StudioError {
  constructor(latest){
    super('A newer review is available. Reopen it before saving another version.',409);
    if(latest)this.latest={id:latest.id,version:latest.version};
  }
}
const seal=(row,trial)=>digest([row.project_id,row.trial,trial.cards,row.id,row.version,row.parent,row.record,row.source]);
const identity=groups=>digest(groups.map(g=>({...g,notes:g.notes.map(({category,text,marks})=>({category,text,marks}))})));

export function feedbackBook(db,write,comparison){
  const list=(p,trial)=>db.prepare(`SELECT id,version,created FROM cover_feedback
    WHERE project_id=? AND trial=? ORDER BY version DESC`).all(p,trial);
  function open(p,id,digests){
    const row=db.prepare('SELECT * FROM cover_feedback WHERE project_id=? AND id=?').get(p,id);
    if(!row)throw new StudioError('Open feedback saved in this project.',404);
    const trial=comparison(p,row.trial);
    if(seal(row,trial)!==row.seal)throw changed();
    const groups=JSON.parse(row.record);
    if(digests&&groups.some(group=>digests[group.index]!==group.digest))throw changed();
    return {id,version:row.version,trial:trial.id,groups};
  }
  function save(p,trialId,digests,data){
    return write(()=>{
      const trial=comparison(p,trialId);
      if(!['import','write','progress'].includes(data?.mode))throw new StudioError('Choose notes to keep or update.');
      let groups;
      try{groups=cleanPackage(data.groups,digests);}
      catch(e){throw new StudioError(e.message);}
      if(data.mode!=='progress'){
        const local=data.mode==='write';
        if(groups.some(g=>!!g.authored!==local||local&&g.notes.some(n=>n.resolved)))
          throw new StudioError('Start a new review with open notes on the selected titles.');
      }
      const source=identity(groups),record=JSON.stringify(groups);
      if(Buffer.byteLength(record)>1024*1024)throw new StudioError('Select fewer notes or shorter drawings.',413);
      const latest=db.prepare('SELECT * FROM cover_feedback WHERE trial=? ORDER BY version DESC LIMIT 1').get(trial.id);
      if(latest)open(p,latest.id,digests);
      if(data.mode!=='progress'){
        // Repeating the same corrections must not undo the creator's decisions.
        const prior=db.prepare(`SELECT id FROM cover_feedback WHERE trial=? AND source=?
          ORDER BY version DESC LIMIT 1`).get(trial.id,source);
        if(prior)return open(p,prior.id,digests);
      }else{
        if(!latest||latest.source!==source)throw changed();
        if(latest.record===record&&(data.parent===latest.id||data.parent===latest.parent))return open(p,latest.id,digests);
      }
      const parent=latest?.id??null;
      if(data.parent!==parent)throw new NewerReview(latest);
      const row={id:randomUUID(),project_id:p,trial:trialId,version:(latest?.version??0)+1,parent,source,record};
      db.prepare('INSERT INTO cover_feedback VALUES (?,?,?,?,?,?,?,?,?)').run(row.id,p,trial.id,row.version,parent,
        record,source,seal(row,trial),new Date().toISOString());
      return open(p,row.id,digests);
    });
  }
  return {list,open,save};
}
