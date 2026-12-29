import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {findSpecialist,specialistTeams} from '../specialist-roster.mjs';
import {matchBrief} from '../crew-vocabulary.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {chair,main} from './meeting-roles.mjs';
import {briefLimit} from './suggest.mjs';
import {stepLimit} from './paths.mjs';
import {compareReviews} from './lead-comparison.mjs';
import {preciseJob} from './precise.mjs';
import {sourceKey} from './handoff.mjs';
import {inLineup} from './lineup-transaction.mjs';

const leadOf=new Map(specialistTeams.flatMap(t=>t.specialists.map(r=>[r.id,t.lead.id])));
const name=id=>findSpecialist(id).name;
const manager=role=>leadOf.get(role)??(role===chair?main:chair);
const check=(ok,message='Choose proposal details for the leads.',status=400)=>{
  if(!ok)throw new StudioError(message,status);
};
const current=ok=>check(ok,'A reply or recipient changed. Reopen Lead reviews to check the details.',409);

// Use only direct responses from this crew's individual assignments. Never
// collect a lead's earlier review as if a contributor had written it.
function material({crew,groups}){
  const invited=new Set(crew.parts.flatMap(p=>p.steps.map(k=>k.slice(1))));
  const excluded=matchBrief(crew.brief).omitted;
  const byLead=new Map();
  for(const g of groups){
    if(!g.lineup)continue;
    for(const task of g.tasks){
      const answer=task.answers.find(a=>a.role===task.address);
      if(!answer)continue;
      const role=manager(answer.role);
      if(!byLead.has(role))byLead.set(role,{role,lead:name(role),guest:!invited.has(role),blocked:excluded.includes(role),items:[]});
      const parts=answer.parts.map(source=>({ref:fingerprint([crew.id,role,sourceKey(source)]),source}));
      byLead.get(role).items.push({author:name(answer.role),mission:answer.mission,parts});
    }
  }
  return [...byLead.values()];
}

// One independent request per recipient. Split a long department at field
// boundaries so no excerpt is truncated and no two departments are mixed.
function distribute(plan,sources,draft){
  const result=[];
  let inputs=[];
  for(const part of sources){
    const together=[...inputs,part];
    if(inputs.length&&(together.length>6||draft({...plan,inputs:together}).question.length>specialistMessageLimit)){
      result.push({...plan,inputs});
      inputs=[];
    }
    inputs.push(part);
  }
  if(inputs.length)result.push({...plan,inputs});
  return result;
}

export function leadReviews(db,write,{open,lineups,individualPlan,draft,insert,clean,fields,uuid}){
  const history=db.prepare(`SELECT DISTINCT l.id,l.version FROM crew_collaboration j
    JOIN lineup_step s ON s.workflow=j.workflow JOIN crew_lineup l ON l.id=s.lineup
    WHERE l.project_id=? AND j.crew=? AND j.stamp LIKE 'heads:%' ORDER BY l.version DESC LIMIT 8`);
  const linked=db.prepare(`SELECT c.id,c.title,c.reviews FROM crew_call c JOIN crew_collaboration j ON c.id=j.crew
    JOIN lineup_step s ON s.workflow=j.workflow WHERE c.project_id=? AND s.lineup=? AND j.stamp LIKE 'heads:%' LIMIT 1`);
  const prior=db.prepare(`SELECT l.id,j.stamp FROM crew_lineup l LEFT JOIN lineup_step s ON s.lineup=l.id AND s.position=1 AND s.prior IS NULL
    LEFT JOIN crew_collaboration j ON j.workflow=s.workflow WHERE l.project_id=? AND l.request=?`);
  const join=db.prepare('INSERT INTO crew_collaboration VALUES (?,?,?)');
  function board(p,id){
    const data=open(p,id);
    return {crew:data.crew,reviews:material(data),recent:history.all(p,id)};
  }
  function prepare(p,input){
    const paired=Object.hasOwn(input??{},'options');
    fields(input,'crew','question','take',...(input?.compare===true?['compare']:[]),...(paired?['options']:[]));
    if(paired)check(input.options?.type==='compare'&&preciseJob(input.options),'Give two different options, one line each.');
    const {crew,take}=input;
    const question=clean(input.question,'Question',briefLimit);
    check(uuid(crew)&&Array.isArray(take)&&take.length>0&&new Set(take).size===take.length&&
      take.every(r=>typeof r==='string'&&/^[a-f0-9]{64}$/u.test(r)));
    const data=open(p,crew);
    const pool=material(data);
    const omitted=matchBrief(question).omitted;
    const remaining=new Set(take),plans=[],guests=[];
    for(const group of pool){
      const inputs=[];
      for(const item of group.items){
        const parts=item.parts.filter(part=>remaining.has(part.ref));
        check(parts.length<=1,'Choose one detail per proposal for this review.');
        if(!parts.length)continue;
        remaining.delete(parts[0].ref);
        inputs.push(parts[0].source);
      }
      if(!inputs.length)continue;
      check(!group.blocked&&!omitted.includes(group.role),'This request excludes '+group.lead+'. Remove their proposals or edit the question.');
      if(group.guest)guests.push(group.role);
      const plan=individualPlan(group.role,question,false,paired?input.options:{type:'choice'});
      for(const job of distribute(plan,inputs,draft)){
        check(draft(job).question.length<=specialistMessageLimit,'Shorten the question or choose a shorter detail for '+group.lead+'.');
        plans.push(job);
      }
    }
    current(!remaining.size);
    check(plans.length&&plans.length<=stepLimit,'Choose fewer details for this round. A lineup has up to '+stepLimit+' steps.');
    const compare=input.compare?compareReviews(plans,question):null;
    if(compare){
      const invited=new Set(data.crew.parts.flatMap(p=>p.steps.map(k=>k.slice(1))));
      const excluded=matchBrief(data.crew.brief).omitted;
      for(const {role,recipient} of compare){
        check(!excluded.includes(role)&&!omitted.includes(role),'This request excludes '+recipient+'. Turn off comparisons or change the request.');
        if(!invited.has(role)&&!guests.includes(role))guests.push(role);
      }
    }
    const steps=plans.map(plan=>{
      const id=plan.jobs[0][0];
      return {recipient:name(id),guest:guests.includes(id),count:plan.inputs.length,question:draft(plan).question};
    });
    const stamp=fingerprint([crew,plans,guests,steps,...(compare?[compare]:[])]);
    return {title:'Lead reviews · '+data.crew.title,plans,question,view:{guests,stamp,steps,...(compare&&{compare})}};
  }
  function preview(p,body){
    fields(body,'kind','input');
    check(body.kind==='heads-preview');
    return prepare(p,body.input).view;
  }
  function save(p,body){
    fields(body,'kind','request','input','guests','stamp');
    const {request,input,guests,stamp}=body;
    check(body.kind==='heads-save'&&uuid(request)&&uuid(input?.crew)&&Array.isArray(guests)&&typeof stamp==='string');
    const signature=(input.compare?'heads:compare:':'heads:')+fingerprint([input,guests,stamp]);
    return inLineup(db,write,token=>{
      const old=prior.get(p,request);
      if(old){
        current(input.compare?old.stamp?.startsWith(signature+':'):old.stamp===signature);
        return {id:old.id,request};
      }
      const {plans,view,question,title}=prepare(p,input);
      current(view.stamp===stamp&&JSON.stringify(view.guests)===JSON.stringify(guests));
      const id=lineups.save(p,{request,piece:null,kind:'custom',title,brief:question,
        steps:[...plans.map(plan=>'@'+plan.jobs[0][0]),...(view.compare??[]).map(step=>'@'+step.role)]},token);
      const tag=view.compare?signature+':'+fingerprint([plans,view.compare]):signature;
      for(const [i,plan] of plans.entries()){
        const parent=plan.inputs[0].source.workflow;
        const entry=insert(p,randomUUID(),parent,plan,{plan,stage:{id,position:i+1,base:null}});
        join.run(entry.id,input.crew,tag);
      }
      return {id,request};
    });
  }
  return {board,preview,save,recent:(p,id)=>history.all(p,id),parent:(p,id)=>{
    const crew=linked.get(p,id);
    return crew&&{...crew,reviews:JSON.parse(crew.reviews)};
  }};
}
