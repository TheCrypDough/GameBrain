import {createHash} from 'node:crypto';
import {matchBrief} from '../crew-vocabulary.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {StudioError} from '../studio-fields.mjs';
import {inLineup} from './lineup-transaction.mjs';
import {leads} from './suggest.mjs';
import {seats} from './sequence.mjs';
import {suggestConnections,suggestedPasses} from './connections/suggest.mjs';
import {workflows} from './workflows.mjs';

export const crewWorkSchema=`
  CREATE TABLE IF NOT EXISTS crew_collaboration (
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),
    crew TEXT NOT NULL REFERENCES crew_call(id), stamp TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS crew_collaboration_call ON crew_collaboration(crew);
  PRAGMA user_version=211;
`;

const invalid=()=>new StudioError('Choose a workflow, a lead and at least one person from this crew.');
const stale=()=>new StudioError('The plan changed. Reopen this collaboration and check the people and handoffs.',409);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v);
const ids=crew=>crew.parts.flatMap(part=>part.steps.map(key=>key.slice(1)));
const name=id=>findSpecialist(id).name;
const signature=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const matches=(body,keys)=>body&&Object.keys(body).sort().join(' ')===keys;

export function options(crew){
  const people=ids(crew);
  const {omitted}=matchBrief(crew.brief);
  return {id:crew.id,people,omitted};
}

function assemble(crew,key,lead){
  const w=workflows.get(key);
  const {people,omitted}=options(crew);
  const roles=w&&[lead,...w.jobs.map(([id])=>id)];
  if(!roles||!leads.has(lead)||lead!==w.lead&&!people.includes(lead)||
    new Set(roles).size!==roles.length||!roles.some(id=>people.includes(id)&&(id===w.lead||id!==lead))||
    roles.some(id=>omitted.includes(id)))throw invalid();
  const {goal,test,jobs,title}=w;
  const advice=suggestConnections(w);
  if(advice.length!==jobs.length-1)throw stale();
  const plan={key,lead,brief:crew.brief,goal,test,jobs,passes:suggestedPasses(advice)};
  const guests=roles.filter(id=>!people.includes(id));
  const steps=seats(plan).map(({id,fields,shape},i)=>{
    const prior=advice.find(r=>r.id===id);
    return {id,name:name(id),shape,job:jobs[i][1],results:fields.map(([,label])=>label),
      read:prior?.read.map(field=>[field.name,field.label])??[],why:prior?.why};
  });
  // Bind the preview to this crew and the actual jobs and transfers, so a
  // catalog change in another version cannot change the submitted work.
  const stamp=signature([crew.id,title,plan,guests,steps]);
  return {plan,view:{title,lead,leader:name(lead),steps,guests,goal,test,stamp}};
}

export function crewCollaborations(db,write,staff,save){
  const byCrew=db.prepare(`SELECT w.id,w.version,w.definition->>'$.title' AS title
    FROM crew_collaboration j JOIN crew_workflow w ON w.id=j.workflow
    WHERE j.crew=? AND w.project_id=? ORDER BY w.version DESC LIMIT 8`);
  const linked=db.prepare(`SELECT c.id,c.title FROM crew_collaboration j JOIN crew_call c ON j.crew=c.id
    WHERE j.workflow=? AND c.project_id=?`);
  const prior=db.prepare(`SELECT w.id,j.stamp,j.crew FROM crew_workflow w
    LEFT JOIN crew_collaboration j ON j.workflow=w.id WHERE w.project_id=? AND w.request=?`);
  const insert=db.prepare('INSERT INTO crew_collaboration VALUES (?,?,?)');
  function preview(p,body){
    if(!matches(body,'crew key kind lead')||body.kind!=='crew-preview')throw invalid();
    return assemble(staff.open(p,body.crew),body.key,body.lead).view;
  }
  function connect(p,body){
    if(!matches(body,'crew guests key kind lead request stamp')||body.kind!=='crew-work'||
      !uuid(body.request)||!Array.isArray(body.guests))throw invalid();
    const {request,crew,key,lead,guests,stamp}=body;
    const receipt=signature([crew,key,lead,guests,stamp]);
    return inLineup(db,write,token=>{
      const previous=prior.get(p,request);
      if(previous){
        if(previous.crew!==crew||previous.stamp!==receipt)throw stale();
        return previous.id;
      }
      const {plan,view}=assemble(staff.open(p,crew),key,lead);
      if(stamp!==view.stamp||JSON.stringify(guests)!==JSON.stringify(view.guests))throw stale();
      const workflow=save(p,{request,parent:null,plan},token);
      insert.run(workflow.id,crew,receipt);
      return workflow.id;
    });
  }
  return {preview,connect,list:(p,id)=>byCrew.all(id,p),parent:(p,id)=>linked.get(id,p)};
}
