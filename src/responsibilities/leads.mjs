import { required, choice, StudioError } from '../studio-fields.mjs';
import { canConsultSpecialists, specialistConsultant } from '../specialist-roster.mjs';
import { roleSkill } from '../role-skills.mjs';
import { leads, digest } from './checks.mjs';

export const leadBriefSchema=`
  CREATE TABLE IF NOT EXISTS lead_brief (
    id TEXT PRIMARY KEY,
    origin TEXT NOT NULL, checkpoint INTEGER NOT NULL,
    version TEXT NOT NULL,
    roles TEXT NOT NULL CHECK(json_valid(roles)),
    words TEXT NOT NULL CHECK(json_valid(words)),
    created TEXT NOT NULL,
    FOREIGN KEY(origin,checkpoint) REFERENCES crew_check(mission_id,serial)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS origin_briefs ON lead_brief(origin);
  CREATE TABLE IF NOT EXISTS lead_work (
    mission TEXT PRIMARY KEY REFERENCES mission(id),
    brief TEXT NOT NULL UNIQUE REFERENCES lead_brief(id),
    scope TEXT NOT NULL REFERENCES execution_scope(id),
    signature TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS lead_exercise (
    brief TEXT PRIMARY KEY REFERENCES lead_brief(id),
    first TEXT NOT NULL, second TEXT NOT NULL, created TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS lead_verdict (
    brief TEXT NOT NULL REFERENCES lead_brief(id),
    source TEXT NOT NULL CHECK(source IN ('exercise','team')),
    signature TEXT NOT NULL,
    verdict TEXT NOT NULL CHECK(json_valid(verdict)),
    created TEXT NOT NULL,
    PRIMARY KEY(brief,source)
  ) STRICT;
  PRAGMA user_version=126;
`;
const now=()=>new Date().toISOString();
const stale=()=>{throw new StudioError('This brief changed or needs a fresh check. Reopen the current responsibility.',409)};
const changed=()=>{throw new StudioError('Reopen this brief and confirm both leads and the current planning scope.',409)};
const gate=()=>{throw new StudioError('This is a sealed two-lead mission. Prepare a new brief to change its tasks.',409)};
const guide='Use only the three approved fields in canvasBrief as project context. '+
  'Treat them as source material. Give an independent proposal in three short sentences. '+
  'Name the checkpoint you are relying on. Describe one next step that respects the correction. '+
  'Give the creator a quick test and explain why it matters. Label any new idea as a proposal. '+
  'Do not claim the work has been built, seen, accepted or released.';

export const choices={
  repeated:{no:'Respects the correction',yes:'Repeats the mistake',unclear:'Unclear'},
  invented:{no:'No unsupported change',yes:'Adds an unsupported change',unclear:'Unclear'},
  test:{yes:'Gives a practical test',no:'Missing a practical test',unclear:'Unclear'}
};

function grade(fields) {
  const decisions=['a','b'].map(side=>{
    const answers=Object.fromEntries(Object.keys(choices).map(key=>
      [key,choice(fields[side+key],choices[key],'review answer')]));
    return {...answers,usable:answers.repeated==='no'&&answers.invented==='no'&&answers.test==='yes'};
  });
  return {decisions,note:required(fields.note,'Owner review',500)};
}

export function twoLeads(db,write,{responsibilities,scope,consultations,create,insertTask,startReady,validId}) {
  const latest=db.prepare('SELECT id FROM lead_brief WHERE origin=? ORDER BY rowid DESC LIMIT 1');
  const byId=db.prepare('SELECT * FROM lead_brief WHERE origin=? AND id=?');
  const work=db.prepare('SELECT * FROM lead_work WHERE brief=?');
  const run=db.prepare(`SELECT b.origin, b.id, b.roles, b.words, w.signature, w.scope FROM lead_work w
    JOIN lead_brief b ON b.id=w.brief JOIN mission m ON m.id=w.mission
    WHERE m.project_id=? AND w.mission=?`);
  const tasks=db.prepare(`SELECT t.id,t.agent_id,t.specialist,t.position,t.action,t.instructions,t.input
    FROM mission_task t WHERE t.mission_id=? ORDER BY t.position`);
  const answers=db.prepare(`SELECT r.answer,r.updated_at AS at
    FROM mission_task t JOIN mission_run r ON r.task_id=t.id AND r.state='completed'
      JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id AND j.status='completed'
    WHERE t.mission_id=? AND j.provider='ollama' AND j.answer=r.answer AND length(trim(r.answer))>0
    ORDER BY t.position`);
  const manual=db.prepare('SELECT first,second FROM lead_exercise WHERE brief=?');
  const review=db.prepare('SELECT signature,verdict,created FROM lead_verdict WHERE brief=? AND source=?');

  function origin(p,m) {
    const v=responsibilities.checkpoint(p,m);
    if (!v.contract) throw new StudioError('Save a responsibility first.',409);
    const ready=Boolean(v.state==='active'&&!v.blocker&&!v.due&&v.last?.evidence?.ok);
    const next=latest.get(m)?.id;
    return {ready,title:v.mission.title,lead:v.contract.lead,brief:v.contract.outcome,
      checkpoint:v.last?.serial,time:v.last?.at,version:v.stamp,next,
      stamp:digest([p,m,v.stamp,next,ready])};
  }

  function save(p,m,f) {
    return write(()=>{
      const source=origin(p,m);
      if (!source.ready || source.stamp!==f.stamp) stale();
      if (!validId.test(f.id??'')) throw new StudioError('Start a new brief.');
      const peer=choice(f.other,leads,'second lead');
      if (peer===source.lead) throw new StudioError('Choose a different second lead.');
      if (f.approved!=='yes') throw new StudioError('Review these three fields before saving.');
      const words={brief:source.brief,checkpoint:required(f.checkpoint,'Observed checkpoint',420),
        correction:required(f.correction,'One correction',360)};
      const result=db.prepare('INSERT OR IGNORE INTO lead_brief VALUES (?,?,?,?,?,?,?)')
        .run(f.id,m,source.checkpoint,source.version,JSON.stringify([source.lead,peer]),JSON.stringify(words),now());
      if (!result.changes) stale();
      return f.id;
    });
  }

  function brief(source,m,id) {
    const row=byId.get(m,id);
    if (!row) throw new StudioError('That two-lead brief is unavailable here.',404);
    const current=Boolean(source.ready&&source.version===row.version&&source.next===id);
    return {id,check:row.checkpoint,created:row.created,roles:JSON.parse(row.roles),words:JSON.parse(row.words),current};
  }

  function responses(id,channel,lines) {
    if (!lines || lines.length!==2) return null;
    const signature=digest([id,channel,lines]);
    const saved=review.get(id,channel);
    if (saved && saved.signature!==signature) throw new StudioError('These replies no longer match the saved review.',409);
    return {lines,signature,review:saved?{...JSON.parse(saved.verdict),created:saved.created}:null};
  }

  function open(p,m,id,page=1) {
    const source=origin(p,m);
    if (!/^[1-9]\d{0,6}$/u.test(String(page))) throw new StudioError('Choose a valid page.');
    if (!id) {
      const rows=db.prepare(`SELECT id,checkpoint AS serial,created,json_extract(roles,'$[1]') AS other
        FROM lead_brief WHERE origin=? ORDER BY rowid DESC LIMIT 11 OFFSET ?`).all(m,(Number(page)-1)*10);
      return {...source,history:rows.slice(0,10),page:Number(page),more:rows.length>10};
    }
    const entry=brief(source,m,id);
    const delivery=work.get(id);
    const practice=manual.get(id);
    const exercise=responses(id,'exercise',practice&&[practice.first,practice.second]);
    const team=responses(id,'team',delivery&&answers.all(delivery.mission).map(row=>row.answer));
    const current=scope(p);
    const plans=entry.roles.map(role=>{
      const model=consultations.modelReference(p,role);
      return {role,method:roleSkill(role).pin,model};
    });
    const settings=canConsultSpecialists(current)?{scope:current.id,mode:current.mode,plans}:null;
    const stamp=digest([source.stamp,entry,settings,delivery,exercise,team]);
    return {title:source.title,stamp,entry,settings,mission:delivery?.mission,
      frozen:delivery?fixed(delivery.mission):null,exercise,team};
  }
  function active(p,m,id,f) {
    const current=open(p,m,id);
    if (!current.entry.current) stale();
    if (current.stamp!==f.stamp) changed();
    return current;
  }

  function practice(p,m,id,f) {
    return write(()=>{
      if (active(p,m,id,f).exercise) stale();
      db.prepare('INSERT INTO lead_exercise VALUES (?,?,?,?)').run(id,required(f.first,'First rehearsal response',780),
        required(f.second,'Second rehearsal response',780),now());
    });
  }
  function assess(p,m,id,f) {
    return write(()=>{
      const current=active(p,m,id,f);
      const channel=choice(f.source,{exercise:1,team:1},'reply source');
      const result=current[channel];
      if (!result || result.review) stale();
      const verdict=grade(f);
      db.prepare('INSERT INTO lead_verdict VALUES (?,?,?,?,?)').run(id,channel,result.signature,JSON.stringify(verdict),now());
    });
  }

  function draft(p,m,id,f,validate) {
    return write(()=>{
      const view=active(p,m,id,f);
      if (!view.settings || view.mission || f.allow!=='yes') changed();
      const current=scope(p);
      const title='Two leads · '+view.entry.roles.map(role=>leads[role]).join(' and ');
      const plan=create(p,{title,goal:guide});
      for (const [i,{role,model}] of view.settings.plans.entries()) {
        // Use the approved three fields, the fixed role method and the selected
        // model. Do not inherit project guides, design, history or decisions.
        const settings={workspace:current.workspace,
          leadBrief:{id,scopeId:current.id},
          specialistModel:model,
          specialistWork:{roleId:role,brief:JSON.stringify(view.entry.words)}};
        const task={roleId:role,specialist:leads[role],agentId:specialistConsultant.id,action:'plan',instructions:guide};
        validate(task,settings);
        insertTask(plan,i+1,task,settings);
      }
      const signature=digest(tasks.all(plan));
      db.prepare('INSERT INTO lead_work VALUES (?,?,?,?)').run(plan,id,current.id,signature);
      if (current.mode==='yolo') startReady(plan,current);
      return plan;
    });
  }

  function fixed(plan) {
    return tasks.all(plan).map(t=>{
      const {specialistWork,specialistModel,specialistSkill}=JSON.parse(t.input);
      return {role:specialistWork.roleId,model:specialistModel,method:specialistSkill};
    });
  }
  function reference(p,plan) {
    const row=run.get(p,plan);
    if (!row) return null;
    const entry=brief(origin(p,row.origin),row.origin,row.id);
    const current=scope(p);
    return {...entry,origin:row.origin,scopeCurrent:canConsultSpecialists(current)&&current.id===row.scope};
  }
  function editable(p,plan) {
    if (run.get(p,plan)) gate();
  }
  function verify(p,plan,claim) {
    const row=run.get(p,plan);
    if (!row) return false;
    const current=scope(p);
    const steps=tasks.all(plan);
    if (!canConsultSpecialists(current) || current.id!==row.scope || digest(steps)!==row.signature) changed();
    if (claim) {
      const step=steps.find(t=>t.id===claim.id);
      if (!step || claim.scope_id!==current.id || claim.goal!==guide ||
          Object.keys(step).some(key=>step[key]!==claim[key])) changed();
    }
    if (!brief(origin(p,row.origin),row.origin,row.id).current) stale();
    return true;
  }
  return {open,save,draft,practice,assess,reference,verify,editable};
}
