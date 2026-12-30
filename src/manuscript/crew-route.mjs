import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {canConsultSpecialists} from '../specialist-roster.mjs';
import {localDefaultName,specialistModelName} from '../subscriptions/page.mjs';

function localDefault(runner){
  if(runner.needsRoleModel||runner.localTextConfigured===false)return 'Unassigned';
  return localDefaultName(runner.configuredLocalModel);
}
const available=runner=>Boolean((runner.specialistTextConfigured??runner.localTextConfigured)&&
  typeof runner.validateTask==='function');

export function crewOffer(p,chapter,tools,film=false,after=null,path=null){
  const {store:{missions},runner,initialWorkspace}=tools;
  const scope=missions.scope(p);
  const desk=chapter===null;
  const {members,receipt}=missions.sceneCrew.roster(p,film,desk);
  const recent=desk?missions.sceneCrew.deskList(p,after,film,path):missions.sceneCrew.list(p,chapter.accepted.id,film);
  const blocked=!available(runner)?'Connect a text model in Providers & models to invite the crew.':
    (scope?!canConsultSpecialists(scope):!initialWorkspace)?'Allow planning for Local specialist conversations in Missions.':
    members.some(m=>runner.roleModelAvailable?.(m.model)===false)?'Review missing models in Providers & models.':'';
  const guides=tools.store.manuscript.continuity.eligible(p,film?'film':'game');
  return {guides,scopeId:scope?.id??'',mode:scope?.mode??'mission',requestId:randomUUID(),receipt,recent,blocked,
    seats:members.map(({name,job,model})=>({name,job,route:model?specialistModelName(model):localDefault(runner),assigned:!!model}))};
}

export async function serveCrew(p,revision,offset,tools,film){
  const {request,response,query,check,formData,runner,initialWorkspace,dispatch,reply}=tools;
  const {manuscript,missions}=tools.store;
  const crew=missions.sceneCrew;
  const post=request.method==='POST';
  const desk=revision===null;
  if(!post&&request.method!=='GET')throw new StudioError('Open the source to invite the crew.',405);
  let id=query.get('mission');
  const inspect=()=>crew.status(p,missions.details(p,id),revision,film);
  if(query.size){
    if(query.size!==1||!id)throw new StudioError('Choose one crew discussion.');
    if(post){
      const {intent,reviewed}=await formData(request,800,['intent','reviewed']);
      check();
      const review=inspect();
      if(!review.action||review.action!==intent||review.reviewed!==reviewed)
        throw new StudioError('Check the current permission, crew and passage before continuing.',409);
      if(intent==='approve')missions.authorize(p,id,'mission',reviewed);
      else missions.setPaused(p,id,intent==='pause');
    }
  }else{
    if(!post)throw new StudioError('Choose a crew discussion.',404);
    const required=['requestId','scopeId','mode','direction','receipt',...(desk?['brief']:['decision','start','end'])];
    if(film)required.push('format');
    const optional=film?['finalImage',...(desk?['path']:[])]:['leftValue','rightValue',...(desk?['left','right','after','approach','path']:[])];
    const fields=await formData(request,desk?20000:9500,required,[...optional,'guidance']);
    check();
    if(!available(runner))throw new StudioError('Connect a text model before asking the team.',409);
    const {decision,start,end,leftValue='',rightValue='',left='',right='',finalImage='',guidance,...draft}=fields;
    if(guidance!==undefined){
      try{draft.guidance=JSON.parse(guidance);}catch{throw new StudioError('Preview the selected guidance again.');}
    }
    if(left.trim()||right.trim())draft.commands={left:left.trim(),right:right.trim()};
    if(desk)draft.brief=draft.brief.replace(/\r\n?/gu,'\n').trim();
    else{
      const pin={decision,start:offset(start),end:offset(end)};
      const selected=manuscript.passage(p,pin);
      if(selected.revision!==revision||selected.changed)throw new StudioError('Choose the active version of this chapter.',409);
      Object.assign(draft,{revision,pin});
    }
    draft.direction=draft.direction.replace(/\s+/gu,' ').trim();
    if(leftValue.trim()||rightValue.trim())draft.kept={leftValue:leftValue.trim(),rightValue:rightValue.trim()};
    if(finalImage.trim())draft.kept={picture3:finalImage.replace(/\r\n?/gu,'\n').trim()};
    crew.checkRequest(p,draft);
    const workspace=!draft.scopeId&&!missions.scope(p)&&initialWorkspace?await initialWorkspace(p):null;
    check();
    id=crew.draft(p,draft,workspace,(task,input)=>runner.validateTask(task,input));
  }
  const review=inspect();
  for(const row of review.replies??[]){
    // Current configuration describes unassigned work only. Even a partially
    // completed run can span a host change. Keep actual receipts separate.
    row.usesDefault=!row.model&&!row.service&&!row.local&&!row.body;
    if(row.service)row.route=specialistModelName(row.service);
    else if(row.body)row.route=row.local||'No model recorded';
    else if(row.model)row.route=specialistModelName(row.model);
    else row.route=row.local||localDefault(runner);
    delete row.model;
    delete row.service;
    delete row.local;
  }
  return reply(response,{...review,dispatch,scopeId:missions.scope(p)?.id,next:randomUUID()});
}
