import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { canConsultSpecialists, findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { scoreComposerId, scoreProposal } from './score-sketch.mjs';

const reopen=()=>new StudioError('Open the score brief again and check the selected reply and planning permissions.',409);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function scoreMissions({db,write,scope,mission,tasks,experimentWork,create,insertTask,startReady,batchIdPattern}) {
  function handoff(projectId,id) {
    const job=mission(projectId,id);
    const steps=tasks(id);
    const first=JSON.parse(steps[0]?.input??'null');
    const q=first?.canvasQuestion;
    const roles=first?.specialistWork?.crew;
    if(q?.delegate!=='custom' || !Array.isArray(roles) || roles.length<2 || roles.length>6 ||
      roles.length+1!==steps.length || !steps.every(task=>task.run_state==='completed' && task.answer &&
        task.agent_id===specialistConsultant.id && task.action==='plan')) throw reopen();
    const replies=steps.slice(1).map((step,i)=>{
      const role=findSpecialist(roles[i]);
      if(!role || JSON.parse(step.input)?.specialistWork?.roleId!==role.id || role.name!==step.specialist) throw reopen();
      return {task:step.id, name:role.name, answer:step.answer};
    });
    return {id,brief:first.specialistWork.creatorHandoff?.practice?.brief ?? job.goal, cues:q.watchPlay??null,replies};
  }

  // Only the one response chosen in the form enters the new task. No
  // filenames or mission identifiers become part of the composer's brief.
  function source(projectId,fields) {
    if(!fields.handoff && !fields.reply && !fields.stamp) return null;
    const origin=handoff(projectId,fields.handoff);
    const reply=origin.replies.find(row=>row.task===fields.reply);
    if(!reply || digest(origin)!==fields.stamp) throw reopen();
    return {handoff:origin.id,reply:reply.task,stamp:fields.stamp,
      text:{brief:origin.brief,cues:origin.cues,author:reply.name,advice:reply.answer}};
  }

  const packet=plan=>({question:plan.brief,...(plan.source && {direction:plan.source.text})});

  function verify(projectId,input,position) {
    const plan=input.scorePlan;
    const current=scope(projectId);
    if(position!==1 || !canConsultSpecialists(current) || current.id!==plan.scopeId ||
      input.specialistWork?.roleId!==scoreComposerId ||
      !isDeepStrictEqual(input.specialistWork.scoreBrief,packet(plan)) ||
      !isDeepStrictEqual(plan.source,source(projectId,plan.source??{}))) throw reopen();
  }

  function plan(projectId,fields,validate) {
    return write(()=>{
      const {scopeId,requestId}=fields;
      const current=scope(projectId);
      if(!canConsultSpecialists(current) || scopeId!==current.id || !batchIdPattern.test(requestId??'')) throw reopen();
      const brief=required(fields.brief?.replace(/\r\n?/gu,'\n'),'Score brief',500);
      const request={scopeId,requestId,brief,source:source(projectId,fields)};
      const prior=db.prepare(`SELECT m.id,t.input FROM mission m JOIN mission_task t ON t.mission_id=m.id
        WHERE m.project_id=? AND t.position=1 AND t.input ->> '$.scorePlan.requestId'=?`).get(projectId,requestId);
      if(prior) {
        if(!isDeepStrictEqual(request,JSON.parse(prior.input).scorePlan)) throw reopen();
        return prior.id;
      }
      const role=findSpecialist(scoreComposerId);
      const task={specialist:role.name,agentId:specialistConsultant.id,action:'plan',
        instructions:'Write a five-note score and vary one musical choice for a private listening test.'};
      const input=experimentWork(projectId,role,current);
      input.scorePlan=request;
      input.specialistWork.scoreBrief=packet(request);
      validate(task,input);
      const id=create(projectId,{title:'Compose a score sketch',goal:brief});
      insertTask(id,1,task,input);
      if(current.mode==='yolo') startReady(id,current);
      return id;
    });
  }

  function proposal(projectId,id) {
    const row=db.prepare(`SELECT t.input,r.answer,j.result -> '$.scoreProposal' AS pick
      FROM mission m JOIN mission_task t ON t.mission_id=m.id JOIN mission_run r ON r.task_id=t.id
      JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id
      WHERE m.project_id=? AND m.id=? AND t.position=1 AND t.action='plan' AND t.agent_id=?
        AND t.input ->> '$.specialistWork.roleId'=? AND t.input -> '$.scorePlan' IS NOT NULL
        AND j.provider='ollama' AND r.state='completed' AND j.status='completed' AND j.answer=r.answer`)
      .get(projectId,id,specialistConsultant.id,scoreComposerId);
    if(!row?.pick) throw new StudioError('Open a completed score sketch in this project.',404);
    try {
      const pick=JSON.parse(row.pick);
      const {scorePlan:request,specialistWork}=JSON.parse(row.input);
      const result=scoreProposal(pick.params);
      if(!isDeepStrictEqual(pick,result.data.scoreProposal) || row.answer!==result.answer ||
        !isDeepStrictEqual(packet(request),specialistWork.scoreBrief)) throw reopen();
      return {id,brief:request.brief,source:request.source,params:pick.params,stamp:digest([id,pick])};
    } catch { throw new StudioError('The score and its saved notes no longer agree. Draft a new sketch.',409); }
  }

  function recent(projectId) {
    return db.prepare(`SELECT m.id, m.goal, m.state, r.state AS result FROM mission m
      JOIN mission_task t ON t.mission_id=m.id LEFT JOIN mission_run r ON r.task_id=t.id
      WHERE m.project_id=? AND t.position=1 AND t.input -> '$.scorePlan' IS NOT NULL
      ORDER BY m.rowid DESC LIMIT 12`).all(projectId);
  }
  return {plan,verify,proposal,recent,handoff(projectId,id) {
    const job=handoff(projectId,id);
    return {...job,stamp:digest(job)};
  }};
}
