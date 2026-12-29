import {findSpecialist} from '../specialist-roster.mjs';
import {StudioError} from '../studio-fields.mjs';
import {matchBrief} from '../crew-vocabulary.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {inviteDepartments,meetingPreview} from './meeting.mjs';
import {workflows} from './workflows.mjs';
import {briefLimit} from './suggest.mjs';
import {selectedParts,sourceParts} from './handoff.mjs';
import {leadReviews} from './lead-reviews.mjs';
import {exactComparison} from './collect.mjs';
import {samePair} from './staff-store.mjs';

// Studio call numbers assignments across departments. A collaboration
// or a different question must never count as another person's answer.
export function currentPicks({crew,groups}){
  return crew.options?groups.filter(g=>g.lineup).flatMap(g=>g.tasks)
    .flatMap((t,index)=>t.answers.filter(({comparison:c,role,correction})=>!correction&&role===t.address&&c?.brief===crew.brief&&
      samePair(crew.options,{...c,type:'compare'})).map(answer=>{
      const {workflow}=t.source;
      const receipt=fingerprint([crew.id,workflow,answer.mission,answer.parts.find(p=>p.field==='pick')?.task,
        answer.parts.map(p=>p.stamp),answer.role,answer.comparison.pick]);
      return {...answer,position:index+1,workflow,receipt};
    })):[];
}

function speaker(id){return findSpecialist(id).name;}

// Only first-hand structured responses count as work by the current
// specialist. Never recycle text received from a different assignment.
function workItem(label,address,source,details){
  const item={label,address,source,answers:[]};
  if(!details)return {...item,state:'unstarted'};
  const {entry,threads}=details;
  if(entry.revised)return {...item,state:'changed'};
  const thread=threads.find(t=>t.mission);
  if(!thread)return {...item,state:'planned'};
  const delivered=new Set();
  for(const row of threads){
    if(!row.mission)continue;
    for(const task of row.tasks){
      if(task.state!=='completed'||!task.contribution||delivered.has(task.role))continue;
      const parts=sourceParts({entry:{plan:{}},threads:[{...row,tasks:[task]}]});
      if(parts.length){
        item.answers.push({mission:row.mission,role:task.role,...exactComparison(details,row,task),
          parts:parts.map(p=>({...p,source}))});
        delivered.add(task.role);
      }
    }
  }
  const stopped=thread.tasks.some(t=>['failed','cancelled','interrupted','needs-evidence'].includes(t.state));
  const complete=thread.tasks.length>0&&thread.tasks.every(t=>t.state==='completed');
  const state=stopped?'stopped':complete?'complete':thread.state==='ready'?'pending':thread.state;
  return {...item,mission:thread.mission,connected:!!thread.connected,state};
}

export function crewDesk(db,write,{staff,lineups,collaborations,project,details,draft,insert,individualPlan,clean,fields,uuid}){
  const receipt=db.prepare(`SELECT w.id,j.stamp,j.crew FROM crew_workflow w
    LEFT JOIN crew_collaboration j ON w.id=j.workflow WHERE w.project_id=? AND w.request=?`);
  // A correction is a new draft. Keep the original discussion readable,
  // but withdraw its recommendation only for the exact answer questioned.
  const correction=db.prepare(`SELECT id FROM crew_workflow WHERE project_id=? AND parent=?
    AND json_extract(definition,'$.correction.task')=? AND json_extract(definition,'$.correction.stamp')=?
    ORDER BY version DESC LIMIT 1`);
  function open(p,id){
    const crew=staff.open(p,id);
    const groups=crew.parts.map(({department,id})=>{
      const {rows}=lineups.open(p,id);
      const tasks=rows.map(({position,key,work})=>workItem(speaker(key.slice(1)),key.slice(1),
        {lineup:id,position,...(work&&{workflow:work.id})},work?details(p,work.id):null));
      return {name:department,lineup:id,tasks};
    });
    if(crew.options)for(const group of groups)for(const task of group.tasks)for(const answer of task.answers){
      if(!answer.comparison)continue;
      const pick=answer.parts.find(part=>part.field==='pick');
      const changed=pick&&correction.get(p,task.source.workflow,pick.task,pick.stamp);
      if(changed)answer.correction=changed.id;
    }
    const joined=collaborations.list(p,id);
    if(joined.length)groups.unshift({name:'Recent collaborations',tasks:joined.map(({id,title})=>
      workItem(title,null,{workflow:id},details(p,id)))});
    return {crew,groups};
  }
  function planFor(p,input){
    fields(input,'crew','brief','to','take','heads','target',...(Object.hasOwn(input,'need')&&input.to!=='meeting'?['need']:[]));
    const {crew:origin,to,take,heads,target}=input;
    if(!uuid(origin)||!Array.isArray(take)||take.length<1||take.length>6||!take.every(key=>typeof key==='string'))
      throw new StudioError('Select one to six proposal fields.');
    const brief=clean(input.brief,'Question',briefLimit);
    const {crew,groups}=open(p,origin);
    const pool=groups.flatMap(g=>g.tasks.flatMap(t=>t.answers.flatMap(a=>a.parts)));
    const inputs=selectedParts(pool,take);
    let plan;
    if(to==='meeting'){
      const {media}=project(p);
      const resolved=target??meetingPreview({key:'department-call',brief,departments:heads,target:null},media).target;
      plan=inviteDepartments({brief,departments:heads,target:resolved},media);
    }else{
      if(typeof to!=='string'||heads!==null||target!==null||!findSpecialist(to)||matchBrief(brief).omitted.includes(to))
        throw new StudioError('Choose a recipient the question allows.');
      if(input.need?.type==='edit')throw new StudioError('Ask for an edit from the original controls.');
      plan=individualPlan(to,brief,false,input.need);
    }
    plan.inputs=inputs;
    const {question}=draft(plan);
    const people=[plan.lead,...plan.jobs.map(([role])=>role)].filter(Boolean);
    const assigned=crew.parts.flatMap(group=>group.steps.map(key=>key.slice(1)));
    const guests=people.filter(id=>!assigned.includes(id));
    const stamp=fingerprint([origin,plan,take,guests]);
    return {plan,view:{people:people.map(id=>({id,name:speaker(id),guest:guests.includes(id)})),
      guests,stamp,question,limit:specialistMessageLimit,title:plan.title,
      ...(plan.meeting&&{target:plan.meeting.target,next:workflows.get(plan.meeting.target).title})}};
  }
  function preview(p,body){
    fields(body,'kind','input');
    return planFor(p,body.input).view;
  }
  function send(p,body){
    fields(body,'kind','request','input','guests','stamp');
    const {request,input,guests,stamp}=body;
    if(!uuid(request)||!Array.isArray(guests)||typeof stamp!=='string'||!uuid(input?.crew))
      throw new StudioError('Review the recipients and question.');
    const signature=fingerprint(['crew-desk',input,guests,stamp]);
    return write(()=>{
      const old=receipt.get(p,request);
      if(old){
        if(old.stamp!==signature||old.crew!==input.crew)throw new StudioError('Reopen the previously saved brief.',409);
        return old.id;
      }
      const {plan,view}=planFor(p,input);
      if(view.stamp!==stamp||JSON.stringify(view.guests)!==JSON.stringify(guests))
        throw new StudioError('Check the updated brief and the people who will receive it.',409);
      if(view.question.length>view.limit)throw new StudioError('Shorten the question or choose fewer fields.');
      const parent=plan.inputs[0].source.workflow;
      const entry=insert(p,request,parent,plan,{plan});
      db.prepare('INSERT INTO crew_collaboration VALUES (?,?,?)').run(entry.id,input.crew,signature);
      return entry.id;
    });
  }
  const heads=leadReviews(db,write,{open,lineups,individualPlan,draft,insert,clean,fields,uuid});
  return {open,preview,send,heads};
}
