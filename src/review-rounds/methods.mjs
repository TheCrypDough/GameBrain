import { randomUUID, createHash } from 'node:crypto';
import { StudioError, required } from '../studio-fields.mjs';
import { findSpecialist } from '../specialist-roster.mjs';
import { digest } from '../responsibilities/checks.mjs';

export const methodSchema=`
  CREATE TABLE IF NOT EXISTS round_method(
    id TEXT PRIMARY KEY,
    origin TEXT NOT NULL UNIQUE REFERENCES round_result(comparison),
    approval TEXT NOT NULL,
    card TEXT NOT NULL CHECK(json_valid(card)),
    created TEXT NOT NULL,
    withdrawn TEXT
  ) STRICT;
  CREATE TABLE IF NOT EXISTS round_method_guide(
    method TEXT PRIMARY KEY REFERENCES round_method(id),
    comparison TEXT NOT NULL UNIQUE REFERENCES round_result(comparison),
    version TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    created TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=130;
`;

const clock=()=>new Date().toISOString();
const held=()=>{throw new StudioError('Review both trials. The method or its supporting evidence is no longer current.',409)};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function field(s,label,limit,lines=false){
  const value=required(s,label,limit).replaceAll('\r\n','\n');
  const invalid=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
  if(invalid.test(lines?value.replaceAll('\n',''):value))throw new StudioError('Use plain text in the method fields.');
  return value;
}

// This is the complete allowlist for the document. No project IDs, prompts,
// evidence, file names or agent history are interpolated into the guide.
export function guideText(card){
  return [card.title,findSpecialist(card.role).name,'','When to use it',card.when,'',
    'Method',card.steps,'','Limits',card.limit,''].join('\n');
}

function compose(f,role){
  const card={id:randomUUID(),role,title:field(f.title,'Method name',78),when:field(f.when,'When to use it',180),
    steps:field(f.steps,'Steps',780,true),limit:field(f.limit,'Limits',230,true)};
  const text=guideText(card);
  if(Buffer.byteLength(text)>4096)throw new StudioError('Keep the complete guide under 4 KiB.');
  return {...card,sha:hash(text)};
}

export function roundMethods(db,write,{library,workbench,open,proofOf,verifyPair}){
  const byId=db.prepare(`SELECT m.*,r.round,r.revision,v.project,
      g.comparison AS saved FROM round_method m JOIN round_result r ON r.comparison=m.origin
      JOIN review_round v ON v.id=r.round LEFT JOIN round_method_guide g ON g.method=m.id
      WHERE m.id=?`);
  const offered=db.prepare(`SELECT m.id,m.card,m.withdrawn,m.origin,g.version
      FROM round_method m JOIN round_result r ON r.comparison=m.origin
      LEFT JOIN round_method_guide g ON g.method=m.id WHERE r.round=?`);
  const document=db.prepare(`SELECT g.comparison,g.version AS versionId,v.asset_id AS assetId
      FROM round_method_guide g JOIN library_version v ON g.version=v.id WHERE g.method=?`);
  const passed=db.prepare(`SELECT id FROM workbench_retest WHERE id=? AND finding_id=? AND
    revision_id=? AND notes=? AND result='passed'`);
  const comparison=db.prepare(`SELECT id FROM revision_comparison WHERE id=? AND project_id=? AND
    baseline_id=? AND candidate_id=? AND criterion=? AND observations=? AND verdict='candidate'`);
  function proof(p,id,outcome){
    const v=open(p,id);
    const result=v.attempts.find(t=>t.comparison===outcome);
    if(!v.available||!v.plan||!result?.afterPlan||!result.qualifies||
        !comparison.get(outcome,p,v.source.revision,result.source.revision,v.plan.test,result.notes))held();
    const target=proofOf(p,result.source);
    if(!target||result.issues.length!==v.issues.length)held();
    for(const [i,issue] of result.issues.entries()){
      if(issue.id!==v.issues[i].id||issue.result!=='passed'||
          !passed.get(issue.retest,issue.id,target.revision,issue.notes)||
          !workbench.replyChecks(p,issue.id).some(check=>check.revision_id===target.revision))held();
    }
    const signature=digest([p,id,v.source,v.before,v.plan,result]);
    return {v,result,signature,material:[v.source.sha,target.sha]};
  }
  function origin(id,p){
    const row=byId.get(id);
    if(!row||row.project===p||row.withdrawn||row.saved)held();
    try{
      const initial=proof(row.project,row.round,row.origin);
      const card=JSON.parse(row.card);
      if(hash(guideText(card))!==card.sha||digest([initial.signature,card])!==row.approval)held();
      return {row,initial,card};
    }catch(error){
      if(error instanceof StudioError)held();
      throw error;
    }
  }

  function options(p){
    const items=db.prepare(`SELECT m.id FROM round_method m JOIN round_result r ON r.comparison=m.origin
      JOIN review_round v ON v.id=r.round LEFT JOIN round_method_guide g ON g.method=m.id
      WHERE m.withdrawn IS NULL AND g.method IS NULL AND v.project<>? ORDER BY m.rowid DESC`).all(p);
    return items.flatMap(row=>{
      try{return [origin(row.id,p).card]}
      catch(error){if(error instanceof StudioError)return [];throw error}
    });
  }
  function choice(p,id){return origin(id,p).card}
  function trial(v,p,f,role){
    if(!f.method&&!f.methodStamp&&!f.trial)return undefined;
    if(!f.method||f.trial!=='yes')throw new StudioError('Confirm the method you intend to test.');
    const {card,initial}=origin(f.method,p);
    if(card.sha!==f.methodStamp||card.role!==role)held();
    if(initial.material.includes(v.source.sha))throw new StudioError('Choose a second original project with different material.',409);
    return {id:card.id,sha:card.sha};
  }
  function status(p,id){
    const {plan}=open(p,id);
    const proposed=offered.all(id).map(m=>({origin:m.origin,id:m.id,title:JSON.parse(m.card).title,
      withdrawn:Boolean(m.withdrawn),saved:Boolean(m.version)}));
    if(!plan?.method)return {proposed};
    const row=byId.get(plan.method.id);
    if(!row||row.project===p)held();
    const card=JSON.parse(row.card);
    if(card.sha!==plan.method.sha||hash(guideText(card))!==card.sha||plan.role!==card.role)held();
    const saved=document.get(card.id);
    const guide=saved&&db.prepare('SELECT 1 FROM round_result WHERE round=? AND comparison=?').get(id,saved.comparison)?saved:null;
    return {proposed,card,withdrawn:Boolean(row.withdrawn),guide,elsewhere:Boolean(saved&&!guide)};
  }

  async function offer(p,id,outcome,f,tools){
    if(f.original!=='yes'||f.share!=='yes')throw new StudioError('Confirm original work and permission to try these lines within this Studio.');
    const original=proof(p,id,outcome);
    if(f.stamp!==original.v.stamp||original.v.plan.method)held();
    const card=compose(f,original.v.plan.role);
    const approval=digest([original.signature,card]);
    await verifyPair(p,original,tools);
    return write(()=>{
      tools.check?.();
      const now=proof(p,id,outcome);
      if(now.v.stamp!==f.stamp||now.signature!==original.signature)held();
      const written=db.prepare('INSERT OR IGNORE INTO round_method VALUES(?,?,?,?,?,NULL)')
        .run(card.id,outcome,approval,JSON.stringify(card),clock());
      if(!written.changes)held();
      return card;
    });
  }
  function withdraw(p,id,method,stamp){
    return write(()=>{
      const row=byId.get(method);
      if(!row||row.round!==id||row.project!==p||row.saved||row.withdrawn||open(p,id).stamp!==stamp)held();
      db.prepare('UPDATE round_method SET withdrawn=? WHERE id=?').run(clock(),method);
    });
  }

  // Re-read both positive results inside the same transaction as the guide.
  // No subsequent copy, stale tab or contradictory retest can replace the proofs.
  function check(p,id,outcome,f){
    const second=proof(p,id,outcome);
    const ref=second.v.plan.method;
    if(!ref||ref.sha!==f.methodStamp||second.v.stamp!==f.stamp)held();
    const {row,initial,card}=origin(ref.id,p);
    if(card.sha!==ref.sha||card.role!==second.v.plan.role||initial.material.some(sha=>second.material.includes(sha)))held();
    return {project:row.project,initial,second,card,signature:digest([initial.signature,second.signature,card])};
  }
  async function save(p,id,outcome,f,tools){
    if(f.original!=='yes'||f.used!=='yes'||f.approved!=='yes')throw new StudioError('Confirm this was a separate original trial of the method and approve the guide.');
    if(!tools.libraryFiles?.retainMethod)throw new StudioError('Connect the private Library first.',409);
    const approved=check(p,id,outcome,f);
    await verifyPair(approved.project,approved.initial,tools);
    await verifyPair(p,approved.second,tools);
    const bytes=Buffer.from(guideText(approved.card));
    return tools.libraryFiles.retainMethod(bytes,file=>write(()=>{
      tools.check?.();
      const current=check(p,id,outcome,f);
      if(current.signature!==approved.signature||file.sha256!==current.card.sha)held();
      const saved=library.saveMethod(p,current.card.title,file);
      db.prepare('INSERT INTO round_method_guide VALUES(?,?,?,?)').run(current.card.id,outcome,saved.versionId,clock());
      return saved;
    }));
  }
  return {offer,choice,trial,status,options,save,withdraw};
}
