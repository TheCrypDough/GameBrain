import {isGameEvent} from '../cinematic-player.mjs';
import {StudioError} from '../studio-fields.mjs';
import {intercutPasses,returnFact,returnLock} from '../levels/intercut-roles.mjs';

function check(ok,message='Reopen the discussion on its original scene set.',status=409){
  if(!ok)throw new StudioError(message,status);
}
function line(value,label,limit){
  const result=value?.trim().replace(/\s+/gu,' ');
  check(result&&result.isWellFormed()&&result.length<=limit&&!/\p{Cc}/u.test(result),
    'Enter '+label+' in up to '+limit+' characters.',400);
  return result;
}

// Team members compare the two descriptions. Keep the actual game event
// identifiers, version IDs, footage and return cues out of the model prompt.
export function planMoment(store,p,current,fields){
  const {request,alternate}=fields;
  const slot=Number(fields.slot);
  const row=current.entries[slot];
  check(row&&String(slot)===fields.slot&&row.event===fields.original);
  check(isGameEvent(alternate)&&!current.entries.some(item=>item.event===alternate),
    'Give B a new event name. Start with a letter and use letters, digits, underscores, dots or hyphens.',400);
  const a=line(fields.a,'the first moment',78),b=line(fields.b,'the second moment',78);
  check(a.toLowerCase()!==b.toLowerCase(),'Describe two different moments to play the scene.',400);
  const note=line(fields.scene,'the scene',200);
  const fact=fields.fact?.trim()?line(fields.fact,'a fact to keep after Skip',120):'';
  const brief=`Scene · ${note}\nA · ${a}\nB · ${b}`;
  const cut={sceneSet:{id:current.id,slot},options:{A:{event:row.event,label:a},B:{event:alternate,label:b}}};
  return store.workflows.planCut(p,request,brief,cut,intercutPasses,fact?returnLock(fact):undefined);
}

export function proposedMoment(store,p,current,query){
  if(!query.has('crew')&&!query.has('moment'))return;
  const choice=query.get('moment');
  check(current&&query.size===2&&['A','B'].includes(choice));
  const {id,plan}=store.workflows.open(p,query.get('crew'));
  const cut=plan.cut,slot=cut?.sceneSet?.slot;
  check(plan.key==='intercut'&&cut?.sceneSet?.id===current.id&&cut.options.A.event===current.entries[slot]?.event);
  const {event,label}=cut.options[choice];
  return {id,choice,slot,event,label,fact:returnFact(plan)};
}
