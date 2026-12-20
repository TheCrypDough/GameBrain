import { roundMethods } from './methods.mjs';
import { verifyCaptions } from '../captions.mjs';
import { randomUUID } from 'node:crypto';
import { required,choice,StudioError } from '../studio-fields.mjs';
import { comparisonVerdicts } from '../revision-comparison.mjs';
import { retestResults } from '../workbench-store.mjs';
import { findSpecialist } from '../specialist-roster.mjs';
import { checkEvidence, digest } from '../responsibilities/checks.mjs';

export const roundSchema=`
  CREATE TABLE IF NOT EXISTS review_round(
    id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES project(id),
    baseline TEXT NOT NULL REFERENCES revision(id),
    record TEXT NOT NULL CHECK(json_valid(record)), created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS round_project ON review_round(project);
  CREATE TABLE IF NOT EXISTS round_issue(
    round TEXT NOT NULL REFERENCES review_round(id),
    finding TEXT NOT NULL REFERENCES workbench_finding(id),
    signature TEXT NOT NULL, PRIMARY KEY(round,finding)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS round_plan(
    round TEXT PRIMARY KEY REFERENCES review_round(id),
    focus TEXT NOT NULL REFERENCES workbench_finding(id),
    detail TEXT NOT NULL CHECK(json_valid(detail)),
    created TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS round_result(
    comparison TEXT PRIMARY KEY REFERENCES revision_comparison(id),
    round TEXT NOT NULL REFERENCES review_round(id),
    revision TEXT NOT NULL REFERENCES revision(id),
    detail TEXT NOT NULL CHECK(json_valid(detail)),
    created TEXT NOT NULL, UNIQUE(round,revision)
  ) STRICT;
  PRAGMA user_version=128;
`;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const clock=()=>new Date().toISOString();
const changed=()=>{throw new StudioError('This round or its evidence changed. Reopen it and check the versions.',409)};
const missing=()=>{throw new StudioError('Open a review round or a saved version in this project.',404)};
const score=(value,name)=>{
  if (typeof value!=='string' || !/^[1-5]$/u.test(value))throw new StudioError('Rate '+name+' from 1 to 5.');
  return Number(value);
};
const scores=f=>({visual:score(f.visual,'visuals'),feel:score(f.feel,'the experience')});
const clean=value=>value.trim().toLowerCase().replace(/\s+/gu,' ');
const proof=issue=>digest([issue.revision_id,issue.id,issue.title,issue.observed,issue.expected,
  issue.frame_ms,issue.clip_id,issue.image]);
const labels={web:'Browser build',video:'Video preview',clip:'Gameplay recording'};
const receipt=({revision,label,kind,key,sha,version,duration,asset,caption})=>({revision,label,kind,key,sha,...(caption&&{caption}),
  ...(version&&{version,duration,asset})});
const fits=(source,item)=>item?.revision_id===source.revision&&
  (!item.clip_id||item.clip_id===source.version)&&
  (item.frame_ms==null||(item.clip_id?source.kind==='clip':source.kind==='video'));
const valid=(t,base)=>t.issues.length>0&&t.issues.every(issue=>issue.result==='passed')&&t.kept==='yes'&&
  t.verdict==='candidate'&&t.after.visual>=base.visual&&t.after.feel>=base.feel&&
  (t.after.visual>base.visual||t.after.feel>base.feel);

export function rounds(db,write,{project,workbench,comparisons,library}) {
  const entries=db.prepare(`SELECT id,label,rowid AS ordinal,
    EXISTS(SELECT 1 FROM revision_web_build b WHERE b.revision_id=r.id) AS web,
    EXISTS(SELECT 1 FROM revision_preview v WHERE v.revision_id=r.id) AS video
    FROM revision r WHERE project_id=? ORDER BY rowid DESC`);
  const clips=db.prepare(`SELECT g.revision_id AS revision,r.label,g.version_id AS version,r.rowid AS ordinal,
    g.duration,v.sha256 AS sha,v.asset_id AS asset,v.size,v.preview
    FROM revision r JOIN library_gameplay g ON g.revision_id=r.id
    JOIN library_version v ON v.id=g.version_id
    JOIN project_library_version p ON p.project_id=r.project_id AND p.version_id=v.id
    WHERE r.project_id=? ORDER BY r.rowid DESC,v.rowid DESC`);
  const web=db.prepare('SELECT build FROM revision_web_build WHERE revision_id=?');
  const captions=db.prepare('SELECT track FROM revision_caption WHERE revision_id=?');
  const movie=db.prepare('SELECT id,type,sha256,size FROM revision_preview WHERE revision_id=?');
  const record=db.prepare('SELECT * FROM review_round WHERE project=? AND id=?');
  const plan=db.prepare('SELECT * FROM round_plan WHERE round=?');
  const issues=db.prepare(`SELECT f.*,g.clip_id FROM workbench_finding f
    LEFT JOIN gameplay_finding g ON g.finding_id=f.id WHERE f.revision_id=? ORDER BY f.rowid DESC`);
  const links=db.prepare('SELECT finding,signature FROM round_issue WHERE round=? ORDER BY rowid');
  const outcomes=db.prepare(`SELECT comparison,revision,detail,created FROM round_result WHERE round=? ORDER BY rowid DESC`);

  function choices(p) {
    project(p);
    const versions=entries.all(p).flatMap(({id,label,ordinal,web,video})=>
      [web?'web':'',video?'video':''].filter(Boolean).map(kind=>({
        kind,revision:id,label,ordinal,key:kind+'-'+id,name:labels[kind]+' · '+label})));
    for(const clip of clips.all(p))versions.push({...clip,kind:'clip',key:'clip-'+clip.version,
      name:labels.clip+' · '+clip.label+' · '+clip.duration.toFixed(2)+'s · '+clip.sha.slice(0,8)});
    return versions.sort((a,b)=>b.ordinal-a.ordinal);
  }
  function locate(s){
    if (!s)missing();
    if (s.kind==='clip')return {...s,ref:{id:s.version,size:s.size,sha256:s.sha,preview:s.preview}};
    if (s.kind==='web'){
      const build=JSON.parse(web.get(s.revision).build);
      return {...s,sha:digest(build.files),ref:{build}};
    }
    const media=movie.get(s.revision);
    const track=JSON.parse(captions.get(s.revision)?.track??'null');
    if(track)verifyCaptions(track);
    const caption=track&&{label:track.label,language:track.language,sha256:track.sha256,burned:Boolean(track.burned)};
    return {...s,sha:media.sha256,caption,ref:{media}};
  }
  const sourceOf=(p,key)=>locate(choices(p).find(v=>v.key===key));
  async function verify(source,tools) {
    if(source.kind==='clip'){
      if(!tools.libraryFiles?.verify)changed();
      try{await tools.libraryFiles.verify(source.ref)}catch{changed()}
    }else{
      const proof=await checkEvidence({evidence:source.kind},{},source.ref,tools);
      if (!proof.ok)throw new StudioError(proof.detail,409);
    }
  }

  function readIssues(s) {
    return issues.all(s.revision).filter(v=>fits(s,v)).map(item=>({...item,image:item.image&&JSON.parse(item.image)}));
  }
  function list(p,number=1) {
    if(!/^[1-9]\d{0,6}$/u.test(String(number)))throw new StudioError('Choose a valid page.');
    const sources=choices(p);
    const history=db.prepare(`SELECT r.id,r.created,json_extract(r.record,'$.intent') AS intent,
      json_extract(r.record,'$.source.label') AS label, p.round IS NOT NULL AS ready,
      (SELECT count(*) FROM round_result h WHERE h.round=r.id) AS attempts
      FROM review_round r LEFT JOIN round_plan p ON p.round=r.id WHERE r.project=?
      ORDER BY r.rowid DESC LIMIT 13 OFFSET ?`).all(p,(Number(number)-1)*12);
    return {sources,page:Number(number),history:history.slice(0,12),more:history.length>12};
  }

  function prepare(p,key) {
    const ref=sourceOf(p,key);
    const source=receipt(ref);
    const findings=readIssues(ref);
    return {source,findings,stamp:digest([p,source,findings.map(proof)])};
  }
  function notes(values,findings) {
    if(!Array.isArray(values)||!values.length||values.length>3)throw new StudioError('Choose one to three reproducible problems.');
    const picked=values.map(v=>{
      if(v?.finding) {
        const item=findings.find(t=>t.id===v.finding);
        if(!item)changed();
        return item;
      }
      return {title:required(v?.title,'Problem title',90),observed:required(v?.observed,'Steps and observation',1300),
        expected:required(v?.expected,'Expected result',400)};
    });
    if(new Set(picked.map(v=>clean(v.observed))).size!==values.length)throw new StudioError('Choose distinct problems for this round.');
    return picked;
  }
  async function pictures(items,tools) {
    try {
      for(const item of items) if (item.image)await tools.workbenchFiles.verify(item.image);
    }catch{throw new StudioError('Verify the saved finding screenshots before continuing.',409)}
  }
  async function start(p,f,tools={}) {
    if(!uuid.test(f.id??'') || f.confirm!=='yes')throw new StudioError('Confirm you tried this version first.');
    const v=prepare(p,f.source);
    if(f.stamp!==v.stamp)changed();
    const selected=notes(f.problems,v.findings);
    const data={source:v.source,intent:required(f.intent,'Request',450),strength:required(f.strength,'Protected strength',300),
      before:scores(f)};
    await verify(sourceOf(p,f.source),tools);
    await pictures(selected,tools);
    return write(()=>{
      tools.check?.();
      if(prepare(p,f.source).stamp!==v.stamp)changed();
      const saved=db.prepare('INSERT OR IGNORE INTO review_round VALUES (?,?,?,?,?)')
        .run(f.id,p,data.source.revision,JSON.stringify(data),clock());
      if(!saved.changes)changed();
      for(const current of selected){
        const id=current.id??workbench.add(p,data.source.revision,{...current,id:randomUUID()},null);
        const issue=current.id?current:{...current,id,revision_id:data.source.revision};
        db.prepare('INSERT INTO round_issue VALUES (?,?,?)').run(f.id,id,proof(issue));
      }
      return f.id;
    });
  }

  function open(p,id,key) {
    const row=record.get(p,id);
    if (!row)missing();
    const data=JSON.parse(row.record);
    const versions=choices(p);
    const active=versions.find(s=>s.key===data.source.key);
    const available=Boolean(active&&digest(receipt(locate(active)))===digest(data.source));
    const baseline=versions.find(s=>s.revision===row.baseline);
    const index=new Map(readIssues(data.source).map(item=>[item.id,item]));
    const saved=links.all(id);
    const problems=saved.map(({finding,signature})=>{
      const item=index.get(finding);
      if(!item||proof(item)!==signature)changed();
      return item;
    });
    const next=plan.get(id);
    const proposal=next?{...JSON.parse(next.detail),primary:next.focus,created:next.created}:null;
    const attempts=outcomes.all(id).map(t=>({...JSON.parse(t.detail),comparison:t.comparison,at:t.created}));
    const candidates=proposal&&available?versions.filter(s=>s.ordinal>baseline.ordinal&&s.kind===data.source.kind&&
      !attempts.some(t=>t.source.revision===s.revision)):[];
    const option=key?candidates.find(s=>s.key===key):null;
    if (key&&!option)changed();
    const target=option?receipt(locate(option)):null;
    const stamp=digest([p,id,data,saved,proposal,attempts,available,target]);
    return {id,...data,stamp,created:row.created,available,issues:problems,plan:proposal,candidates,attempts,target,
      state:proposal?'ready':'intent'};
  }

  function ready(p,id,f) {
    return write(()=>{
      const v=open(p,id);
      if (v.plan||!v.available||v.stamp!==f.stamp)changed();
      if(f.ready!=='yes'||!v.issues.some(t=>t.id===f.primary))throw new StudioError('Select a finding and confirm this one change.');
      const role=f.role || (project(p).media==='game'?'game-systems-lead':'cinematics-editorial-lead');
      if(!findSpecialist(role))throw new StudioError('Choose a responsible specialist.');
      const detail={role,method:methods.trial(v,p,f,role),change:required(f.change,'One change',380),test:required(f.test,'Repeatable check',360),
        checkpoint:db.prepare('SELECT max(rowid) AS latest FROM revision').get().latest};
      db.prepare('INSERT INTO round_plan VALUES (?,?,?,?)').run(id,f.primary,JSON.stringify(detail),clock());
    });
  }

  function review(v,f){
    if(f.confirm!=='yes'||!Array.isArray(f.results)||f.results.length!==v.issues.length)throw new StudioError('Retest each original problem first.');
    const result={source:v.target,after:scores(f),kept:choice(f.kept,{yes:1,no:1,unclear:1},'protected strength result'),
      verdict:choice(f.verdict,comparisonVerdicts,'version preference'),notes:required(f.notes,'Review observations',1200),
      issues:v.issues.map((issue,i)=>({id:issue.id,result:choice(f.results[i]?.result,retestResults,'retest result'),
        notes:required(f.results[i]?.notes,'Retest observation',500)}))};
    return {...result,qualifies:valid(result,v.before)};
  }
  async function compare(p,id,f,tools={}) {
    if(!f.candidate)changed();
    const v=open(p,id,f.candidate);
    if(!v.plan||!v.available||!v.target||f.stamp!==v.stamp)changed();
    if(v.target.sha===v.source.sha&&v.target.caption?.sha256===v.source.caption?.sha256)throw new StudioError('These versions have identical material. Choose a changed version.',409);
    const decision=review(v,f);
    const a=sourceOf(p,v.source.key),b=sourceOf(p,v.target.key);
    await verify(a,tools);
    await verify(b,tools);
    await pictures(v.issues,tools);
    return write(()=>{
      tools.check?.();
      if(open(p,id,f.candidate).stamp!==v.stamp)changed();
      const comparison=comparisons.create(p,{id:randomUUID(),baseline:a.revision,candidate:b.revision,criterion:v.plan.test});
      comparisons.review(p,comparison,{verdict:decision.verdict,observations:decision.notes});
      for (const item of decision.issues) {
        item.retest=workbench.retest(p,item.id,{revisionId:b.revision,result:item.result,notes:item.notes});
      }
      db.prepare('INSERT INTO round_result VALUES (?,?,?,?,?)').run(comparison,id,b.revision,
        JSON.stringify({...decision,afterPlan:b.ordinal>v.plan.checkpoint}),clock());
      return comparison;
    });
  }
  function question(p,id,role) {
    const v=open(p,id);
    if(!v.available || v.plan?.role!==role || !v.plan)changed();
    return {id,body:`Help me plan one change. ${v.plan.change}\nKeep this strength. ${v.strength}\nCheck it this way. ${v.plan.test}\nSuggest one practical step and a risk. Label any new idea as a proposal.`};
  }
  async function verifyRequest(p,id,tools){
    const v=open(p,id);
    if(!v.available||!v.plan)changed();
    await verify(sourceOf(p,v.source.key),tools);
    await pictures(v.issues,tools);
    tools.check();
    if(open(p,id).stamp!==v.stamp)changed();
  }
  function proofOf(p,saved){
    const active=choices(p).find(s=>s.key===saved.key);
    if(!active)return null;
    const located=locate(active);
    return digest(receipt(located))===digest(saved)?located:null;
  }
  async function verifyPair(p,{v,result},tools) {
    const a=proofOf(p,v.source),b=proofOf(p,result.source);
    if(!a||!b)changed();
    await verify(a,tools);
    await verify(b,tools);
    await pictures(v.issues,tools);
    tools.check?.();
  }
  const methods=roundMethods(db,write,{library,workbench,open,proofOf,verifyPair});
  return {list,prepare,start,open,ready,compare,question,verifyRequest,methods};
}
