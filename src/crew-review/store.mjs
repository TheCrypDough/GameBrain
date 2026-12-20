import { required,choice,StudioError } from '../studio-fields.mjs';
import { specialistConsultant,findSpecialist } from '../specialist-roster.mjs';
import { roleSkill } from '../role-skills.mjs';
import { digest } from '../responsibilities/checks.mjs';
import { routeIdea, practice, candidates, reviewLabels } from './choice.mjs';

export const reviewPracticeSchema=`
  CREATE TABLE IF NOT EXISTS crew_choice_review(
    task TEXT PRIMARY KEY REFERENCES mission_task(id),
    fingerprint TEXT NOT NULL,
    result TEXT NOT NULL CHECK(json_valid(result)),
    created TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=127;
`;

const methods=Object.fromEntries([['none','Ask a person'],...candidates.map(r=>[r.id,r.name])]);
const missing=()=>{throw new StudioError('Choose a completed task or example in this project.',404)};
const stale=()=>{throw new StudioError('This task or review changed. Reopen it before comparing.',409)};
const example=id=>practice.find(p=>p.id===id);
const only=(x,keys)=>Boolean(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k)));

function plainInput(item) {
  if(!item.worker || item.hasHistory || !item.input || item.input.length>32768) return false;
  const input=JSON.parse(item.input);
  const work=input.specialistWork??input.consultation;
  return only(input,['workspace','specialistModel','specialistGuides','specialistSkill','specialistWork','consultation'])&&
    (!input.specialistGuides||Array.isArray(input.specialistGuides)&&!input.specialistGuides.length)&&
    !(input.specialistWork&&input.consultation)&&only(work,['roleId','project','maxWords'])&&
    Boolean(findSpecialist(work.roleId))&&only(work.project,['title','description','media']);
}

// The task is a completed historical record. The real assignment, report,
// project and signed-in account are never passed to the method matcher.
const info=`FROM mission_task t JOIN mission m ON m.id=t.mission_id
  JOIN mission_run r ON r.task_id=t.id AND r.state='completed'
  LEFT JOIN crew_choice_review h ON h.task=t.id`;

export function crewReview(db,write,requireProject) {
  const detail=db.prepare(`SELECT t.id,m.id AS mission,t.specialist,t.action,t.agent_id AS agent,t.instructions AS words,
    t.input,m.scope_id,m.approved_by,m.ready_at,r.updated_at,r.answer,r.delivery_id,h.fingerprint,h.result,h.created,
    (SELECT count(*) FROM mission_task s WHERE s.mission_id=m.id) AS steps,
    j.id AS worker,json_extract(j.input,'$.provider') AS provider,
    COALESCE(json_array_length(j.input,'$.context.specialistHistory'),0)>0 AS hasHistory
    ${info}
    LEFT JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id AND j.provider='ollama'
      AND j.status='completed' AND j.answer=r.answer
    WHERE m.project_id=? AND t.id=? AND m.scope_id IS NOT NULL`);
  const rows=db.prepare(`SELECT t.id,t.position,m.title,t.action,r.updated_at AS at,
    h.task IS NOT NULL AS rated
    ${info}
    WHERE m.project_id=? AND m.scope_id IS NOT NULL ORDER BY r.updated_at DESC,t.rowid DESC LIMIT 13 OFFSET ?`);
  const stats=db.prepare(`SELECT count(*) AS total,
    COALESCE(sum(json_extract(h.result,'$.methodAgrees')),0) AS method,
    COALESCE(sum(json_extract(h.result,'$.depthAgrees')),0) AS depth,
    COALESCE(sum(json_extract(h.result,'$.methodAgrees') AND json_extract(h.result,'$.depthAgrees')),0) AS both,
    COALESCE(sum(json_extract(h.result,'$.short')),0) AS short,
    COALESCE(sum(json_extract(h.result,'$.advice.role') IS NULL),0) AS declined
    FROM crew_choice_review h JOIN mission_task t ON t.id=h.task
    JOIN mission m ON m.id=t.mission_id WHERE m.project_id=?`);
  function list(project,number=1) {
    requireProject(project);
    if (!/^[1-9]\d{0,6}$/u.test(String(number))) throw new StudioError('Choose a valid page.');
    const history=rows.all(project,(Number(number)-1)*12);
    return {tasks:history.slice(0,12),page:Number(number),more:history.length>12,stats:{...stats.get(project)}};
  }

  function snapshot(p,id) {
    requireProject(p);
    const demo=example(id);
    const task=demo??detail.get(p,id);
    if (!task) missing();
    const {result,fingerprint,created,...source}=task;
    const hash=digest([p,source]);
    if (result && fingerprint!==hash) stale();
    const request=demo??{words:task.words,action:task.action,separate:task.steps===1,
      approved:task.approved_by==='Studio operator',provider:task.agent===specialistConsultant.id?task.provider:null,
      plain:plainInput(task),complete:Boolean(task.ready_at&&task.answer?.trim())};
    const advice=result?null:routeIdea(request);
    const view={id,tutorial:Boolean(demo),title:demo?.title,mission:task.mission,
      words:request.words,action:request.action,approved:request.approved,separate:request.separate,
      route:request.provider??'unknown',extra:!request.plain,comparison:result?JSON.parse(result):null,
      stamp:digest([hash,advice,result,created])};
    return {hash,view,advice,actual:task.specialist,created};
  }
  function score(p,id,f,tutorial) {
    if (Boolean(example(id))!==tutorial) missing();
    const {view,advice,hash,actual}=snapshot(p,id);
    if(view.comparison||view.stamp!==f.stamp) stale();
    const role=choice(f.role,methods,'method');
    const depth=choice(f.depth,reviewLabels,'review depth');
    const reason=tutorial?null:required(f.why,'Reason for your choice',480);
    if(!tutorial&&f.confirm!=='yes') throw new StudioError('Confirm your expected method and review first.');
    const comparison={actual,reason,advice,role,depth,pin:role==='none'?null:roleSkill(role).pin,
      methodAgrees:role===(advice.role??'none'),depthAgrees:depth===advice.path,
      short:depth==='full'&&advice.path==='focused'};
    if(!tutorial){
      db.prepare('INSERT INTO crew_choice_review VALUES (?,?,?,?)').run(id,hash,JSON.stringify(comparison),new Date().toISOString());
    }
    return {...view,comparison};
  }
  return {list,open:(p,id)=>snapshot(p,id).view,tryExample:(p,id,f)=>score(p,id,f,true),
    rate:(p,id,f)=>write(()=>score(p,id,f,false))};
}
