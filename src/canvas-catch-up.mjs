import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {studioLead} from './lead-review.mjs';
import {roleSkill} from './role-skills.mjs';
import {canConsultSpecialists,findSpecialist,specialistConsultant} from './specialist-roster.mjs';
import {StudioError} from './studio-fields.mjs';
import {fingerprint,isSubscription} from './subscriptions/host.mjs';
import {canvasTextSource} from './subscriptions/registry.mjs';

const retryable=new Set(['failed','interrupted']);
const orderedTitles=new Set(['Crew handoff','Guided team discussion']);
const supported=new Set(['Canvas specialist question','Canvas team plan','Missing Canvas replies','Compare saved Canvas replies',...orderedTitles]);
const stale=()=>new StudioError('Reopen the original question. The team, permissions, replies or model choices changed.',409);
const only=(data,fields)=>data&&Object.keys(data).every(key=>fields.includes(key));
const originalKeys=['scopeId','direct','requestId','recipients','signature','planningFocus','teamPlan','catchUp'];

// Plain questions and lead-directed Canvas text chains. Private consultations,
// structured field routing, review protocols and tool jobs have other gates.
function eligible(row,ordered){
  const {input:v,agent_id:agent}=row;
  if(!v?.canvasQuestion||row.action!=='plan'||!only(v.canvasQuestion,ordered?[...originalKeys,'delegate','watchPlay','leadTask','previousTask','continued']:originalKeys)||
     !only(v,['workspace','specialistGuides','specialistModel','projectDecisions','specialistWork',
       'specialistSkill','canvasQuestion','canvasTeamReview','leadReview','canvasTextUse']))return false;
  if(agent===studioLead.id)return only(v.canvasTeamReview,ordered?['focus','singlePlan']:['focus'])&&
    only(v.leadReview,['project','brief','assignments','priorReports','canvasReference','compareAction','gameDesign'])&&
    !v.specialistWork;
  if(agent!==specialistConsultant.id||v.canvasTeamReview||v.leadReview||v.canvasTextUse||
     !only(v.specialistWork,['project','roleId','brief','gameDesign','canvasSource',
       ...(ordered?['creatorHandoff','crew']:[])]))return false;
  if(v.specialistWork.creatorHandoff&&!only(v.specialistWork.creatorHandoff,['watchPlay','next']))return false;
  const {canvasSource:source,roleId}=v.specialistWork;
  return findSpecialist(roleId)?.name===row.specialist&&
    only(source,['kind','author','body','postId','missionId','briefId','roleId','previousQuestion',
      'excerpt','canvasReference','previousView'])&&['brief','handoff','direct'].includes(source.kind);
}

const role=row=>row.agent_id===studioLead.id?studioLead.guideRoleId:row.input.specialistWork.roleId;
const fields='m.id AS mission_id,m.state AS phase,m.goal,m.title,m.brief_id,t.id,t.position,t.agent_id,t.specialist,t.action,t.instructions,t.input,r.state,r.answer';

// A retry appends a new mission. Never edit the runs, billing history or
// model receipts of a finished assignment. Resolve every slot back to the
// first question, even if more than one retry was interrupted.
export function canvasCatchUp({db,scope,write,mission,create,insertTask,startReady,consultations}){
  function rows(p,id){
    return db.prepare(`SELECT ${fields} FROM mission m JOIN mission_task t ON t.mission_id=m.id
      LEFT JOIN mission_run r ON r.task_id=t.id
      WHERE m.project_id=? AND m.id=? ORDER BY t.position`).all(p,id)
      .map(t=>({...t,input:JSON.parse(t.input)}));
  }
  const successor=(p,id)=>db.prepare(`SELECT m.id,t.input ->> '$.canvasQuestion.catchUp.key' AS key
    FROM mission m JOIN mission_task t ON m.id=t.mission_id AND t.position=1
    WHERE m.project_id=? AND t.input ->> '$.canvasQuestion.catchUp.parent'=?`).get(p,id);

  function collect(p,id){
    const seen=new Set(),chain=[];
    for(let turn=id;turn;){
      if(seen.has(turn))return;
      seen.add(turn);
      const list=rows(p,turn);
      if(!list.length||!supported.has(list[0].title)||!list.every(t=>t.input?.canvasQuestion))return;
      chain.unshift(list);
      turn=list[0].input.canvasQuestion.catchUp?.parent;
    }
    const first=chain[0][0],q=first.input.canvasQuestion;
    const ordered=orderedTitles.has(first.title),names=q.recipients;
    if(ordered!==Boolean(q.delegate)||!chain.every(list=>list.every(row=>eligible(row,ordered))))return;
    if(ordered&&(!['game','film','audience','custom'].includes(q.delegate)||
       !isDeepStrictEqual(first.input.specialistWork.crew,chain[0].filter(t=>t.agent_id===specialistConsultant.id)
         .slice(1).map(t=>role(t)))))return;
    if(!Array.isArray(names)||(q.teamPlan&&names.includes(studioLead.name))||names.length<2||new Set(names).size!==names.length||!q.signature)return;
    const root=first.mission_id,source=first.input.specialistWork.canvasSource;
    const wanted=q.teamPlan?[...names,studioLead.name]:names;
    const slots=new Map();
    for(const list of chain){
      const head=list[0],step=head.input.canvasQuestion;
      if(head.goal!==first.goal||head.brief_id!==first.brief_id||!!step.teamPlan!==!!q.teamPlan||
         (head!==first&&step.catchUp?.root!==root))return;
      const active=wanted.filter(name=>slots.get(name)?.state!=='completed');
      if(!isDeepStrictEqual(active,list.map(row=>row.specialist)))return;
      for(const row of list){
        if(row.input.canvasQuestion.scopeId!==q.scopeId)return;
        if(row.agent_id===studioLead.id){
          if(!q.teamPlan||row!==list.at(-1))return;
        }else{
          if(!isDeepStrictEqual(row.input.specialistWork.canvasSource,source))return;
          if(ordered){
            const index=names.indexOf(row.specialist),step=row.input.canvasQuestion;
            if(index<0||step.leadTask!==(index?first.id:undefined)||
               step.previousTask!==(index>1?slots.get(names[index-1])?.id:undefined)||
               !!step.continued!==(head!==first))return;
          }
        }
        slots.set(row.specialist,row);
      }
    }
    const all=[...slots.values()];
    if(all.some(t=>t.state==='completed'&&!t.answer?.trim()))return;
    const people=all.filter(t=>t.agent_id===specialistConsultant.id);
    const kept=people.filter(t=>t.state==='completed');
    if(ordered&&kept.some((row,index)=>row!==people[index]))return;
    return {first,root,q,people,kept,all,source,ordered,head:chain.at(-1)[0],round:chain.length};
  }

  function prepare(p,turn){
    const {q,all,root,head,first,source,round,people,kept}=turn;
    const missing=all.filter(t=>retryable.has(t.state));
    const current=scope(p);
    if(head.phase!=='ready'||!kept.length||!missing.length||
       !all.every(t=>t.state==='completed'||retryable.has(t.state)))return;
    if(current?.id!==q.scopeId||!canConsultSpecialists(current))
      return {reason:'The planning permissions changed. Open a fresh question under the current scope.'};
    const choices=[];
    for(const t of missing){
      const member=role(t);
      const settings=consultations.taskSettings(p,member);
      if(!current.agents.includes(t.agent_id)||t.input.workspace!==current.workspace||
          !isDeepStrictEqual(t.input.specialistGuides,settings.specialistGuides)||
          !isDeepStrictEqual(t.input.specialistSkill,roleSkill(member)?.pin))
        return {reason:'The assignment, guides or skill changed. Start a fresh question to use the new material.'};
      const {specialistModel:model}=settings;
      const online=isSubscription(model?.provider);
      if(online&&!canvasTextSource(source))return {reason:'This question includes a version or other evidence. Choose a local model for '+t.specialist+'.'};
      choices.push({t,member,model,online});
    }
    const key=fingerprint([p,root,head.mission_id,current.id,first.goal,first.brief_id,round,
      all.map(t=>[t.id,t.state,t.answer,t.instructions,t.input]),choices.map(c=>[c.member,c.model])]);
    return {key,current,choices};
  }

  function view(p,id){
    const turn=collect(p,id);
    if(!turn)return;
    const {people,root,round,kept,q}=turn;
    if(round===1&&!kept.length)return;
    const next=successor(p,id);
    let offer;
    if(!next){
      try{offer=prepare(p,turn);}
      catch(e){
        if(!(e instanceof StudioError))throw e;
        offer={reason:e.message};
      }
    }
    if(!offer&&!next&&round===1)return;
    const choices=offer?.choices?.map(({t,member,model,online})=>({
      member,name:t.specialist,model,online,planner:t.agent_id===studioLead.id,
      changed:!isDeepStrictEqual(model,t.input.specialistModel),prior:t.input.specialistModel
    }));
    const planner=turn.all.find(t=>t.agent_id===studioLead.id);
    return {root,round,ordered:turn.ordered,plannerState:planner?.state,next:next?.id,choices,reason:offer?.reason,key:offer?.key,mode:offer?.current?.mode,
      planning:q.teamPlan,answered:kept.length,total:people.length,
      people:people.map(t=>({name:t.specialist,mission:t.mission_id,id:t.id,state:t.state,
        answer:t.state==='completed'?t.answer:undefined}))};
  }
  function draft(p,parent,key,validateTask,needsRoleModel=false){
    return write(()=>{
      mission(p,parent);
      const next=successor(p,parent);
      if(next){
        if(next.key!==key)throw stale();
        return next.id;
      }
      const turn=collect(p,parent);
      const offer=turn&&prepare(p,turn);
      if(!offer?.key||offer.key!==key)throw stale();
      const {current,choices}=offer,{root,first,q}=turn;
      if(needsRoleModel&&choices.some(c=>!c.model))throw new StudioError('Choose a model for every missing role first.',409);
      const compare=choices.length===1&&choices[0].t.agent_id===studioLead.id;
      const title=compare?'Compare saved Canvas replies':'Missing Canvas replies';
      const id=create(p,{title,goal:first.goal,briefId:first.brief_id});
      const sequence=turn.kept.map(t=>t.id);
      const recipients=choices.filter(c=>c.t.agent_id===specialistConsultant.id).map(c=>c.t.specialist);
      for(const [i,{t,model,online}] of choices.entries()){
        const task={specialist:t.specialist,agentId:t.agent_id,action:t.action,instructions:t.instructions};
        // Preserve the question-time snapshot. For a handoff use the
        // original lead and the immediate predecessor in the recovered order.
        const {specialistSkill,specialistModel,canvasTextUse,...input}=t.input;
        input.specialistModel=model;
        if(online&&t.agent_id===studioLead.id)input.canvasTextUse='comparison';
        input.canvasQuestion={scopeId:q.scopeId,
          ...(turn.ordered&&t.agent_id===specialistConsultant.id&&{continued:true,leadTask:first.id,
            ...(sequence.length>1&&{previousTask:sequence.at(-1)})}),
          ...(!i&&{
          recipients:compare?[studioLead.name]:recipients,requestId:randomUUID(),signature:key,catchUp:{parent,root,key},
          ...(q.direct&&!compare&&{direct:true}),...(q.teamPlan&&{teamPlan:true,planningFocus:q.planningFocus})
        })};
        validateTask(task,input);
        sequence.push(insertTask(id,i+1,task,input));
      }
      if(current.mode==='yolo')startReady(id,current);
      return id;
    });
  }
  function verify(p,id){
    const turn=collect(p,id);
    if(!turn||turn.round===1||turn.q.scopeId!==scope(p)?.id)throw stale();
    // Like the original Plan draft, this one keeps its reviewed model
    // assignments if the creator changes future role defaults.
    if(turn.kept.length!==turn.people.filter(t=>t.mission_id!==id).length)throw stale();
  }
  // The planner gets one answer per original recipient in the original order.
  // The slots include their real task IDs. An incomplete round cannot compare.
  function replies(p,id){
    const turn=collect(p,id);
    if(!turn||turn.round===1||turn.people.length!==turn.kept.length)return [];
    return turn.kept.map(t=>({...t,input:JSON.stringify(t.input)}));
  }
  function handoff(claim){
    const turn=collect(claim.project_id,claim.mission_id);
    if(!turn?.ordered||turn.round===1||turn.q.scopeId!==scope(claim.project_id)?.id)return;
    const index=turn.people.findIndex(t=>t.id===claim.id&&t.mission_id===claim.mission_id);
    if(index<1||turn.kept.length!==index)return;
    return {lead:turn.first,previous:index>1?turn.people[index-1]:null,index};
  }
  // A comparison-only round has no new specialist task from which to
  // read the source. Resolve it from the same validated question chain.
  function source(p,id){
    const turn=collect(p,id);
    if(!turn||turn.round<2||turn.people.length!==turn.kept.length)throw stale();
    return turn.source;
  }
  return {view,draft,verify,replies,handoff,source};
}
