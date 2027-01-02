import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {intents} from './matches.mjs';
import {decisions} from './takes.mjs';

// Link a direction back to a private observation. Only project_decision's
// creator-authored fields can enter a future specialist's context.
export const shotDecisionSchema=`
  CREATE TABLE IF NOT EXISTS project_decision_shot (
    decision_id TEXT PRIMARY KEY REFERENCES project_decision(id),
    take_review TEXT REFERENCES shot_take_review(id),
    match_note TEXT REFERENCES shot_match_note(id),
    digest TEXT NOT NULL CHECK(length(digest)=64),
    CHECK((take_review IS NULL)<>(match_note IS NULL))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS decisions_by_take ON project_decision_shot(take_review);
  CREATE INDEX IF NOT EXISTS decisions_by_match ON project_decision_shot(match_note);
  PRAGMA user_version=269;
`;
const missing=()=>new StudioError('Open a saved take or continuity note from this project.',404);
const takeLabel=r=>r.code+'-T'+String(r.ordinal).padStart(2,'0');
const code=/^(take|match)\.([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/u;
export function shotSource(db,p,token,related=false){
  const match=typeof token==='string'&&code.exec(token);
  if(!match)throw missing();
  const [,kind,id]=match;
  const take=kind==='take';
  const row=take?db.prepare(`SELECT r.*,t.board,t.version,t.shot,t.code,t.ordinal,t.file,t.start_ms,t.end_ms,t.reference_id
    FROM shot_take_review r JOIN shot_take t ON t.id=r.take_id WHERE t.project_id=? AND r.id=?`).get(p,id):
    db.prepare('SELECT * FROM shot_match_note WHERE project_id=? AND id=?').get(p,id);
  if(!row)throw missing();
  if(!take){
    const view=db.prepare('SELECT watch FROM shot_match_view WHERE note=?').get(id);
    if(view)row.watch=view.watch;
  }
  // Digest only immutable source data. Later notes and superseding private
  // decisions must never rewrite a prior observation or its link.
  const digest=createHash('sha256').update(JSON.stringify([p,token,row])).digest('hex');
  const anchor='/'+row.board+'/'+row.version;
  const path=(take?'/content/takes'+anchor+'/'+row.shot:'/content/matches'+anchor+'?'+
    new URLSearchParams(JSON.parse(row.picks).map(value=>['set',value])))+'#decision-'+id;
  const label=take?takeLabel(row)+(row.mark_ms===null?'':' · '+row.mark_ms/1000+' s'):row.asset+' · Board v'+row.version;
  const source={token,id,take,digest,path,label,revision:row.revision,note:take?row.note:row.reason,
    intent:take?decisions[row.decision]:intents[row.intent]};
  if(!related)return source;
  const newer=take?db.prepare('SELECT id FROM shot_take_review WHERE take_id=? ORDER BY revision DESC LIMIT 1').get(row.take_id):
    db.prepare(`SELECT id FROM shot_match_note WHERE project_id=? AND board=? AND version=? AND earlier=? AND later=? AND asset=?
      ORDER BY revision DESC LIMIT 1`).get(p,row.board,row.version,row.earlier,row.later,row.asset);
  const others=take?db.prepare(`SELECT r.id,r.note,r.decision,t.code,t.ordinal FROM shot_take_review r
    JOIN shot_take t ON r.take_id=t.id WHERE t.project_id=? AND t.board=? AND t.shot=? AND r.id<>? AND r.note<>''
    ORDER BY r.rowid DESC LIMIT 4`).all(p,row.board,row.shot,id):
    db.prepare('SELECT * FROM shot_match_note WHERE project_id=? AND asset=? AND id<>? ORDER BY rowid DESC LIMIT 4').all(p,row.asset,id);
  return {...source,newer:newer.id!==id?kind+'.'+newer.id:null,
    others:others.map(s=>({token:kind+'.'+s.id,note:take?s.note:s.reason,label:take?takeLabel(s)+' · '+decisions[s.decision]:
      s.asset+' · '+intents[s.intent]}))};
}

export function currentShotRule(db,p,source){
  const by=source.take?'take_review':'match_note';
  const current=db.prepare(`SELECT d.id,d.title,d.outcome,d.direction,d.rationale,s.digest FROM project_decision_shot s
    JOIN project_decision d ON d.id=s.decision_id WHERE d.project_id=? AND s.${by}=? AND NOT EXISTS
      (SELECT 1 FROM project_decision newer WHERE newer.supersedes=d.id)`).get(p,source.id);
  if(current&&source.digest!==current.digest)throw new StudioError('The original note changed. Check this source before using it.',409);
  return current;
}

export function linkShot(db,decision,token,digest){
  const [,kind,id]=code.exec(token);
  db.prepare('INSERT INTO project_decision_shot VALUES (?,?,?,?)')
    .run(decision,kind==='take'?id:null,kind==='match'?id:null,digest);
}
