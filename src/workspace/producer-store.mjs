import {matchBrief} from '../crew-vocabulary.mjs';
import {producerUpdates} from './pulse.mjs';
import {savedComparison} from './lead-comparison.mjs';
import {studioCall} from './studio-call.mjs';
import {suggestConnections,suggestedPasses} from './connections/suggest.mjs';
import {sequencePlan} from './sequence.mjs';
import {productionRoute,routeSteps,roomRoute} from './production-route.mjs';
import {teamHandoffs} from './team-handoffs.mjs';
import {workPatterns} from './work-patterns.mjs';
import {stepBrief} from './step-brief.mjs';
import {handoffReviews} from './transfer-review.mjs';
import {startingTeams} from './starting-teams.mjs';
import {productionLinks} from './production-links.mjs';
import {selectTeam,fits,suggestedLinks,canReceive,readTransfer,reserveTransfer,pendingTransfers,controlTransfers,advanceTransfer,exportable} from './transfers.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {findSpecialist,canConsultSpecialists} from '../specialist-roster.mjs';
import {roleSkill} from '../role-skills.mjs';
import {clientAssignments} from '../subscriptions/routing.mjs';
import {fingerprint,isSubscription} from '../subscriptions/host.mjs';
import {studioWorkReview} from '../creative-review.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {individualPlan,standard,prepared,workflowMessage} from './store.mjs';
import {workflows as templates} from './workflows.mjs';
import {stepLimit} from './paths.mjs';
import {inLineup} from './lineup-transaction.mjs';

export const producerSchema=`
  CREATE TABLE IF NOT EXISTS lineup_call (
    id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES project(id),
    lineup TEXT NOT NULL REFERENCES crew_lineup(id),request TEXT NOT NULL,
    signature TEXT NOT NULL,mode TEXT NOT NULL,made_at TEXT NOT NULL,
    UNIQUE(project_id,request)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS lineup_mission (
    workflow TEXT PRIMARY KEY REFERENCES lineup_step(workflow),
    call_id TEXT NOT NULL REFERENCES lineup_call(id),position INTEGER NOT NULL,
    mission TEXT UNIQUE NOT NULL REFERENCES mission(id),
    UNIQUE(call_id,position)
  ) STRICT;
  PRAGMA user_version = 184;
`;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v);
function requireThat(condition,issue='Check the selected assignments.',code=400){
  if(!condition)throw new StudioError(issue,code);
}
function exact(value,...keys){
  requireThat(value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key)));
}
const stale=ok=>requireThat(ok,'A request, model or permission changed. Reopen the Producer room to check the current assignments.',409);

// One estimate per unchanged starting order. No project or request data
// enters the reusable catalog. Producer rechecks actual assignments.
export function teamLimits(){
  return Object.fromEntries(startingTeams(templates.values()).flatMap(team=>{
    const rows=team.steps.map((key,index)=>{
      const plan=standard(key,team.ask,team.kind);
      return {key,position:index+1,plan,message:workflowMessage(plan),
        title:plan.title,stamp:true,receive:true,options:exportable(plan)};
    });
    const result=teamHandoffs(rows,fits);
    return result?[[team.key,{limit:result.limit,step:result.bottleneck}]]:[];
  }));
}

export function producerDesk(db,write,project,workflows,missions){
  const receipt=db.prepare(`SELECT m.position,m.workflow,m.mission FROM lineup_mission m WHERE m.call_id=?
    AND NOT EXISTS(SELECT 1 FROM lineup_transfer t WHERE t.call_id=m.call_id AND t.position=m.position)
    ORDER BY m.position`);
  const summary=db.prepare(`SELECT m.id,m.state,m.scope_id,count(*) AS total,
    sum(CASE WHEN r.state='completed' THEN 1 ELSE 0 END) AS done,
    sum(CASE WHEN r.state IN ('failed','cancelled','interrupted','needs-evidence') THEN 1 ELSE 0 END) AS held
    FROM mission m JOIN mission_task t ON t.mission_id=m.id LEFT JOIN mission_run r ON r.task_id=t.id
    WHERE m.project_id=? AND m.id=? GROUP BY m.id`);

  function room(p,id,runner,continuing=null){
    const {media}=project(p),lineup=workflows.lineups.open(p,id),scope=missions.scope(p);
    const configured=typeof runner.validateTask==='function'&&Boolean(runner.specialistTextConfigured??runner.localTextConfigured);
    const allowed=canConsultSpecialists(scope);
    const routing=missions.consultations.routing(p);
    function recipient(role){
      const model=routing.selected.get(role);
      const online=isSubscription(model?.provider);
      const missing=runner.roleModelAvailable?.(model)===false||(!model&&(runner.needsRoleModel||runner.localTextConfigured===false));
      return {role,name:findSpecialist(role).name,method:roleSkill(role).pin,
        model,online,missing:!!missing,defaultModel:model?null:runner.configuredLocalModel??null};
    }
    const options=workflows.staff.options(p,id);
    const {batches,waiting}=pendingTransfers(db,p,id);
    const rows=lineup.rows.map(({position,key,work,direction,response})=>{
      const display=work?.title??(key.startsWith('@')?findSpecialist(key.slice(1)).name:templates.get(key).title);
      const named={position,key,work,title:display,...(direction&&{direction}),...(response&&{response})};
      const brief=stepBrief(lineup.brief,direction);
      const transfer=waiting.get(position);
      if(transfer&&transfer.batch!==continuing)return {...named,transfer};
      if(work?.mission){
        const state=summary.get(p,work.mission);
        const {scope_id,...progress}=state;
        return {...named,progress:{...progress,retired:state.state!=='draft'&&scope_id!==scope?.id}};
      }
      if(work?.decision==='complete')return {...named,finished:true};
      let plan;
      try{
        plan=work?workflows.open(p,work.id).plan:options?
          individualPlan(key.slice(1),brief,false,options):standard(key,brief,media,response);
        if(!work&&direction){
          const {omitted}=matchBrief(brief);
          if(omitted.includes(plan.lead)||plan.jobs.some(([role])=>omitted.includes(role)))
            return {...named,issue:'The direction excludes someone in this step. Adjust the assignment first.'};
        }
      }
      catch(error){
        if(error instanceof StudioError)return {...named,issue:error.message};
        throw error;
      }
      const message=workflowMessage(plan);
      if(plan.lead&&plan.jobs.length<2||message.question.length>specialistMessageLimit)
        return {...named,issue:'Open this step to adjust the assignments or shorten the request.'};
      const lead=plan.lead?recipient(plan.lead):null;
      const crew=message.crew.map(recipient);
      // Includes the exact text, standard assignments, skill and model
      // choice. A stale tab cannot reuse a different team's empty slot.
      const stamp=fingerprint([p,id,position,work?.id,work?.decision,scope?.id,scope?.mode,plan,message,lead,crew]);
      // An alternate plan is an explicit, reviewable choice for a fresh
      // assignment. Existing workflows always keep the sequence they saved.
      let connected;
      if(!work&&lead){
        const advice=suggestConnections(plan);
        if(advice.length===plan.jobs.length-1){
          const {sequence}=sequencePlan(plan,suggestedPasses(advice));
          connected={sequence,stamp:fingerprint([stamp,sequence]),why:advice.map(r=>r.why)};
        }
      }
      return {...named,plan,message,lead,crew,stamp,connected,options:exportable(plan),receive:canReceive({work,plan})};
    });
    const recipe=roomRoute(rows);
    const compare=savedComparison(db,p,id,rows);
    const advice=compare?{compare}:recipe?{why:recipe.why,links:suggestedLinks(rows,recipe)}:productionLinks(rows,fits);
    const combined=compare?undefined:teamHandoffs(rows,fits);
    return {lineup,rows,batches,advice:combined?.pair?undefined:advice,combined,configured,allowed,scopeId:scope?.id,mode:scope?.mode};
  }


  // No runner, mission, permission or routing required. The work stays
  // private until the creator explicitly asks for a reply elsewhere.
  function editors(p,id){
    const {media}=project(p),lineup=workflows.lineups.open(p,id);
    const {waiting}=pendingTransfers(db,p,id);
    const options=workflows.staff.options(p,id);
    const rows=lineup.rows.map(row=>{
      const {position,key,work}=row;
      if(work)return {...row,entry:workflows.open(p,work.id)};
      const title=key.startsWith('@')?findSpecialist(key.slice(1)).name:templates.get(key).title;
      const blocked=issue=>({...row,title,issue});
      if(waiting.has(position))return blocked('Waiting for a connected handoff in the Producer room.');
      if(options)return blocked('Keep both options together. Prepare this comparison from the lineup.');
      try{
        const brief=stepBrief(lineup.brief,row.direction);
        const {omitted}=matchBrief(brief);
        const plan=standard(key,brief,media,row.response);
        if(omitted.includes(plan.lead)||plan.jobs.some(([role])=>omitted.includes(role)))
          return blocked('Your brief excludes someone in this assignment. Review the team.');
        if(plan.lead&&plan.jobs.length<2||workflowMessage(plan).question.length>specialistMessageLimit)
          return blocked('Adjust the team or shorten the request first.');
        return {...row,plan,stamp:fingerprint([p,id,position,key,plan])};
      }catch(error){
        if(error instanceof StudioError)return blocked(error.message);
        throw error;
      }
    });
    return {lineup,rows};
  }

  function saveEditorDrafts(p,body){
    exact(body,'kind','lineup','steps');
    const {lineup,steps}=body;
    requireThat(body.kind==='editor-drafts'&&uuid(lineup)&&Array.isArray(steps)&&steps.length>0&&steps.length<=stepLimit);
    const seen=new Set();
    for(const pair of steps){
      requireThat(Array.isArray(pair)&&pair.length===2);
      const [position,stamp]=pair;
      requireThat(Number.isInteger(position)&&position>0&&position<=stepLimit&&!seen.has(position)&&
        typeof stamp==='string'&&/^[a-f0-9]{64}$/u.test(stamp));
      seen.add(position);
    }
    return inLineup(db,write,token=>{
      const {rows}=editors(p,lineup);
      const selected=steps.map(([position,stamp])=>{
        const row=rows[position-1];
        requireThat(row?.stamp===stamp,'This lineup changed. Refresh the editors and check the assignments.',409);
        return row;
      });
      const created=selected.map(({position,plan})=>{
        const {id}=workflows.save(p,{request:randomUUID(),parent:null,plan:prepared(plan),
          stage:{id:lineup,position,base:null}},token);
        return {position,id};
      });
      return {created};
    });
  }

  function dispatch(p,call,position,method,runner,row,current,token){
    const lineup=current.lineup.id,ordered=method==='ordered';
    const models=clientAssignments(p,missions.consultations.routing(p))??{};
    const workflow=row.work?.id??workflows.save(p,{request:randomUUID(),parent:null,plan:prepared(row.plan),
      stage:{id:lineup,position,base:null}},token).id;
    const subject='workflow.'+workflow,review=studioWorkReview({workflows},p,subject);
    stale(review.question===row.message.question&&review.lead===row.plan.lead);
    const mission=missions.draftCanvasQuestion(p,{kind:'direct',scopeId:current.scopeId,requestId:randomUUID(),
      roleIds:review.crew,...(ordered&&{handoffLead:row.lead.role}),teamReceipt:models,studioWork:subject,
      reviewDraft:review,question:review.question},(task,input)=>runner.validateTask(task,input),token);
    db.prepare('INSERT INTO lineup_mission VALUES (?,?,?,?)').run(workflow,call,position,mission);
  }

  function prepare(p,body){
    exact(body,'request','plan');
    const {request,plan}=body;
    const route=productionRoute(plan?.key);
    requireThat(route&&uuid(request)&&typeof plan.brief==='string'&&plan.brief.trim(),
      'Add a short request so all three steps can use it.');
    return inLineup(db,write,token=>{
      const title=templates.get(plan.key).title;
      const id=workflows.lineups.save(p,{request,piece:null,kind:'custom',
        title,brief:plan.brief,steps:routeSteps(plan.key,route)},token);
      // Save the exact edited middle team. The two individual assignments
      // are only created if selected in Producer room.
      const work=workflows.save(p,{request,parent:null,plan,stage:{id,position:2,base:null}},token);
      return {id,workflow:work.id};
    });
  }

  function submit(p,body,runner){
    exact(body,'request','lineup','teams');
    const {request,lineup,teams}=body;
    requireThat(uuid(request)&&uuid(lineup)&&Array.isArray(teams)&&teams.length>0&&teams.length<=stepLimit);
    const seen=new Set(),links=new Map();
    for(const row of teams){
      const linked=Object.hasOwn(row??{},'after');
      exact(row,'position','stamp','method',...(linked?['after']:[]),...(row?.review===true?['review']:[]));
      requireThat(!row.review||linked,'Choose earlier answers for the handoff review.');
      const {position,stamp,method}=row;
      requireThat(Number.isInteger(position)&&position>0&&position<=stepLimit&&!seen.has(position)&&
        typeof stamp==='string'&&/^[a-f0-9]{64}$/u.test(stamp)&&['separate','ordered'].includes(method));
      if(linked)links.set(position,readTransfer(row.after,position,seen));
      seen.add(position);
    }
    const signature=fingerprint([lineup,teams.map(t=>[t.position,t.stamp,t.method,...(links.has(t.position)?[links.get(t.position)]:[]),...(t.review?[true]:[])])]);
    return inLineup(db,write,token=>{
      const prior=db.prepare('SELECT id,signature,mode FROM lineup_call WHERE project_id=? AND request=?').get(p,request);
      if(prior){
        stale(prior.signature===signature);
        return {mode:prior.mode,created:receipt.all(prior.id)};
      }
      const current=room(p,lineup,runner);
      stale(current.allowed&&current.configured);
      const call=randomUUID();
      db.prepare('INSERT INTO lineup_call VALUES (?,?,?,?,?,?,?)')
        .run(call,p,lineup,request,signature,current.mode,new Date().toISOString());
      for(const {position,stamp,method,review} of teams){
        const row=selectTeam(current.rows[position-1],stamp);
        const ordered=method==='ordered';
        stale(row?.stamp===stamp&&(!ordered||row.lead)&&(!row.plan.sequence||ordered)&&
          !row.crew.some(r=>r.missing)&&(!ordered||!row.lead.missing));
        if(links.has(position))reserveTransfer(db,call,lineup,row,{method,after:links.get(position),review},current.rows);
        else dispatch(p,call,position,method,runner,row,current,token);
      }
      return {mode:current.mode,created:receipt.all(call)};
    });
  }
  const patterns=workPatterns(db,{write,project,workflows,room});
  function openRoom(p,id,runner){
    const desk=room(p,id,runner);
    const pattern=patterns.attached(p,desk);
    return pattern?{...desk,pattern}:desk;
  }
  return {call:studioCall(db,write,workflows.staff,room,dispatch),
    editors,saveEditorDrafts,patterns,
    reviews:handoffReviews({db,write,workflows,room,dispatch}),
    room:openRoom,updates:producerUpdates(db,project,workflows,missions),submit,prepare,
    control:(p,body)=>controlTransfers(db,write,p,body),
    advance:runner=>advanceTransfer(db,write,workflows,room,dispatch,runner)};
}
