import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {localDefaultName,specialistModelName} from '../subscriptions/page.mjs';
import {authors} from './writer-crew.mjs';

function fallback(runner){
  return runner.needsRoleModel||runner.localTextConfigured===false?'Unassigned':localDefaultName(runner.configuredLocalModel);
}
function line(model,runner){
  return model?specialistModelName(model):fallback(runner);
}
export function writerChoices(p,first,second,{store:{missions},runner}){
  const writers=authors.map(({id,name,job})=>({id,name,job,route:line(missions.consultations.modelReference(p,id),runner)}));
  return {writers,...missions.writerRoom.choices(p,first,second)};
}
function invalid(){throw new StudioError('Open this discussion with its original pair of drafts.');}
function parse(text){
  try{return JSON.parse(text);}catch{invalid();}
}
export async function serveWriterRoom(p,first,tools){
  const {request,response,query,check,formData,runner,initialWorkspace,dispatch,reply,store:{missions}}=tools;
  const post=request.method==='POST',room=missions.writerRoom;
  if(!post&&request.method!=='GET')throw new StudioError('Open the writing room.',405);
  const second=query.get('with');
  let id=query.get('mission');
  if(!second||first===second||query.size!==(id?2:1))invalid();
  const inspect=()=>room.status(p,missions.details(p,id),first,second);
  if(id){
    if(post){
      const {intent,reviewed}=await formData(request,800,['intent','reviewed']);
      check();
      const review=inspect();
      if(!review.action||review.action!==intent||review.reviewed!==reviewed)
        throw new StudioError('Review the current discussion and permissions before continuing.',409);
      if(intent==='approve')missions.authorize(p,id,'mission',reviewed);
      else missions.setPaused(p,id,intent==='pause');
    }
  }else{
    if(!post)invalid();
    const {selection,requestId,receipt}=await formData(request,10240,['selection'],['requestId','receipt']);
    check();
    const ref=parse(selection);
    if(ref?.first!==first||ref?.second!==second||(receipt===undefined)!==(requestId===undefined))invalid();
    const host=fallback(runner);
    const preview=room.preview(p,ref,host);
    const {seats,mode,source,labels,scopeId}=preview;
    const blocked=preview.blocked||
      (!(runner.specialistTextConfigured??runner.localTextConfigured)||typeof runner.validateTask!=='function'?
        'Connect a text model in Providers & models to invite this team.':
        !scopeId&&!initialWorkspace?'Set up planning permissions in Missions first.':
        seats.some(s=>runner.roleModelAvailable?.(s.model)===false||line(s.model,runner)==='Unassigned')?
        'Choose a model for each participant in Providers & models.':'');
    if(receipt===undefined){
      return reply(response,{requestId:randomUUID(),receipt:preview.receipt,mode,source,labels,blocked,
        seats:seats.map(({name,job,part,model})=>({name,job,part,route:line(model,runner)}))});
    }
    if(blocked)throw new StudioError(blocked,409);
    const workspace=!scopeId&&initialWorkspace?await initialWorkspace(p):null;
    check();
    id=room.draft(p,ref,requestId,receipt,host,workspace,(task,input)=>runner.validateTask(task,input));
  }
  const review=inspect();
  for(const row of review.replies){
    row.route=row.service?specialistModelName(row.service):row.local||(row.words?'No model recorded':line(row.model,runner));
    delete row.model;
    delete row.service;
    delete row.local;
  }
  return reply(response,{...review,dispatch});
}
