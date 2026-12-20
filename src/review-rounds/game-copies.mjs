import { required, StudioError } from '../studio-fields.mjs';
import { digest } from '../responsibilities/checks.mjs';
import { copyKind, inspectGame, buildCopy, auditCopy } from './game-worker.mjs';

export const gameCopySchema=`
  CREATE TABLE IF NOT EXISTS round_copy(
    id TEXT PRIMARY KEY,
    round TEXT NOT NULL REFERENCES round_plan(round),
    state TEXT NOT NULL CHECK(state IN ('running','stopped','complete')),
    plan TEXT NOT NULL CHECK(json_valid(plan)),
    revision TEXT UNIQUE REFERENCES revision(id),
    report TEXT CHECK(json_valid(report)),
    started INTEGER NOT NULL,
    expires INTEGER NOT NULL,
    ended INTEGER,
    CHECK((state='complete')=(revision IS NOT NULL AND report IS NOT NULL))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS one_active_copy ON round_copy(round) WHERE state!='stopped';
  CREATE INDEX IF NOT EXISTS round_copy_history ON round_copy(round);
  PRAGMA user_version=129;
`;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const timeout=5*60*1000;
const stale=()=>{throw new StudioError('Reopen the ready request. The copy, evidence or task changed.',409)};
const visible=(item,now)=>item&&({...item,plan:JSON.parse(item.plan),
  report:item.report&&JSON.parse(item.report),expired:item.state==='running'&&item.expires<=now});

export function gameCopies(db,write,{rounds,library,insertRevision,webBuild,npcCards}) {
  const latest=db.prepare('SELECT * FROM round_copy WHERE round=? ORDER BY rowid DESC LIMIT 1');
  const stop=db.prepare("UPDATE round_copy SET state='stopped',ended=? WHERE id=? AND state='running'");
  function inspect(p,id){
    const round=rounds.open(p,id);
    if(!round.plan||!round.available||round.source.kind!=='web'||npcCards.revision(round.source.revision))return {};
    const build=webBuild(round.source.revision);
    const kind=copyKind(build);
    if(!kind)return {};
    const task=visible(latest.get(id),Date.now());
    const available=!task||task.state==='stopped'||task.expired;
    return {round,kind,build,task,available};
  }
  function status(p,id){
    const {kind,task,available}=inspect(p,id);
    return kind?{kind,task,available}:null;
  }

  function pins(p,build) {
    const s=build.provenance;
    const selection=library.pinnedEnvironment(p,s.environmentVersion);
    if(selection.kit.id!==s.kitVersion||selection.kit.sha256!==s.kitSha256||selection.profile.sha256!==s.profileSha256)stale();
    return selection;
  }
  async function prepare(p,id,tools){
    const {kind,round,build,task,available}=inspect(p,id);
    if(!kind||!available)stale();
    if(!tools.webBuilds||!tools.scratchRoot||!tools.libraryFiles)throw new StudioError('Connect Studio storage to build a copy.',409);
    const selection=pins(p,build);
    const stamp=digest([round.stamp,build,task?.id,task?.state]);
    await rounds.verifyRequest(p,id,tools);
    const inspected=await inspectGame(build,tools);
    tools.check();
    const assertCurrent=()=>{
      tools.check();
      const current=inspect(p,id);
      if(current.round?.stamp!==round.stamp||digest(current.build)!==digest(build))stale();
      pins(p,build);
      return current;
    };
    const {options,summary}=inspected;
    const proposal={kind,stamp:digest([stamp,options,summary]),options,focus:summary.focus,advice:summary.advice,
      results:summary.results,method:summary.method};
    const checkOffer=()=>{
      const now=assertCurrent();
      if(!now.available||now.task?.id!==task?.id||now.task?.state!==task?.state)stale();
      return now.task;
    };
    checkOffer();
    return {proposal,build,selection,inspected,round,checkOffer,assertCurrent};
  }
  async function preview(p,id,tools){return (await prepare(p,id,tools)).proposal}

  async function run(p,id,fields,tools){
    if(fields.approved!=='yes'||typeof fields.id!=='string'||!uuid.test(fields.id))
      throw new StudioError('Confirm this one change and the private copy first.');
    const label=required(fields.label,'New revision name',80);
    const {proposal,build,selection,inspected,round,checkOffer,assertCurrent}=await prepare(p,id,tools);
    if(fields.stamp!==proposal.stamp)stale();
    const change=proposal.options.find(option=>option.key===fields.change);
    if(!change)throw new StudioError('Choose a different setting from this game.');
    const {kind}=proposal;
    const {revision:baseline,sha}=round.source;
    const plan={kind,baseline,sha,role:round.plan.role,finding:round.plan.primary,label,change,stamp:proposal.stamp};
    write(()=>{
      const previous=checkOffer();
      const now=Date.now();
      if(previous?.expired)stop.run(now,previous.id);
      const saved=db.prepare("INSERT OR IGNORE INTO round_copy(id,round,state,plan,started,expires) VALUES (?,?,'running',?,?,?)")
        .run(fields.id,id,JSON.stringify(plan),now,now+timeout);
      if(!saved.changes)stale();
    });
    function checkClaim(){
      const {task}=assertCurrent();
      if(task?.id!==fields.id||task.state!=='running'||task.expired||digest(task.plan)!==digest(plan))stale();
    }
    try{
      return await buildCopy({build,revisionId:baseline,selection,selectionTools:tools,inspected,change},async candidate=>{
        checkClaim();
        const report=await auditCopy({original:build,candidate,kind,change},tools);
        await rounds.verifyRequest(p,id,tools);
        await tools.webBuilds.verify(candidate);
        return write(()=>{
          checkClaim();
          const notes=`One approved change · ${change.description}. ${report.after.filter(r=>r.finished).length} of ${report.after.length} simulated finishes. Awaiting player review.`;
          const revision=insertRevision(p,{label,destination:'browser',notes},null,null,candidate);
          const done=db.prepare("UPDATE round_copy SET state='complete',ended=?,revision=?,report=? WHERE id=? AND state='running'")
            .run(Date.now(),revision,JSON.stringify(report),fields.id);
          if(!done.changes)stale();
          return revision;
        });
      });
    }catch(error){
      write(()=>stop.run(Date.now(),fields.id));
      throw error;
    }
  }
  return {status,preview,run};
}
