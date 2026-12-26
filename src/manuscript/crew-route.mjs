import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {canConsultSpecialists} from '../specialist-roster.mjs';
import {clientName} from '../subscriptions/page.mjs';

function destination(model){
  return model?(clientName(model.provider)??'Local')+' · '+model.model:'Local default';
}
const available=runner=>Boolean((runner.specialistTextConfigured??runner.localTextConfigured)&&
  typeof runner.validateTask==='function');

export function crewOffer(p,chapter,tools,film=false){
  const {store:{missions},runner,initialWorkspace}=tools;
  const scope=missions.scope(p);
  const {members,receipt}=missions.sceneCrew.roster(p,film);
  const recent=missions.sceneCrew.list(p,chapter.accepted.id,film);
  const blocked=!available(runner)?'Connect a text model in Providers & models to invite the crew.':
    (scope?!canConsultSpecialists(scope):!initialWorkspace)?'Allow planning for Local specialist conversations in Missions.':
    members.some(m=>runner.roleModelAvailable?.(m.model)===false)?'Review missing models in Providers & models.':'';
  return {scopeId:scope?.id??'',mode:scope?.mode??'mission',requestId:randomUUID(),receipt,recent,blocked,
    seats:members.map(({name,job,model})=>({name,job,route:destination(model)}))};
}

export async function serveCrew(p,revision,offset,tools,film){
  const {request,response,query,check,formData,runner,initialWorkspace,dispatch,reply}=tools;
  const {manuscript,missions}=tools.store;
  const crew=missions.sceneCrew;
  const post=request.method==='POST';
  if(!post&&request.method!=='GET')throw new StudioError('Open the chapter to invite the crew.',405);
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
    const required=['decision','start','end','requestId','scopeId','mode','direction','receipt'];
    if(film)required.push('format');
    const fields=await formData(request,7500,required,film?['finalImage']:['leftValue','rightValue']);
    check();
    if(!available(runner))throw new StudioError('Connect a text model before asking the team.',409);
    const {decision,start,end,leftValue='',rightValue='',finalImage='',...draft}=fields;
    const pin={decision,start:offset(start),end:offset(end)};
    const selected=manuscript.passage(p,pin);
    if(selected.revision!==revision||selected.changed)throw new StudioError('Choose the active version of this chapter.',409);
    draft.direction=draft.direction.replace(/\s+/gu,' ').trim();
    if(leftValue.trim()||rightValue.trim())draft.kept={leftValue:leftValue.trim(),rightValue:rightValue.trim()};
    if(finalImage.trim())draft.kept={picture3:finalImage.replace(/\r\n?/gu,'\n').trim()};
    const invite={...draft,revision,pin};
    crew.checkRequest(p,invite);
    const workspace=!draft.scopeId&&!missions.scope(p)&&initialWorkspace?await initialWorkspace(p):null;
    check();
    id=crew.draft(p,invite,workspace,(task,input)=>runner.validateTask(task,input));
  }
  const review=inspect();
  for(const row of review.replies??[]){
    row.route=row.service?destination(row.service):row.body&&row.local||destination(row.model);
    delete row.model;
    delete row.service;
    delete row.local;
  }
  return reply(response,{...review,dispatch,scopeId:missions.scope(p)?.id,next:randomUUID()});
}
