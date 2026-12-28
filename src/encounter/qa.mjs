import {options} from './rules.mjs';
import {guardTrial} from './replay.mjs';
import {trialForms,trialSeats,trialShape} from './qa-roles.mjs';

function one(config,run,tick,press,guard){
  const frame=run.frames[tick];
  const contact=frame.opening+config.warning+(frame.turn===1?30:0);
  // A press on the first contact tick is too late. This is the same
  // no-guard outcome but retain the attempted tick in the comparison.
  const late=press===contact,early=press!==null&&press<frame.opening;
  const outcome=guardTrial({...config,guard},run,tick,late||early?null:press);
  return {...outcome,press,late,early,guard};
}

// A prediction never enters the simulator. Only known, bounded control
// choices can influence the experiments. Keep all evidence separate.
export function evaluateTrial(config,run,tick,role,contribution){
  const {shape,fields}=contribution??{};
  if(!Object.hasOwn(trialSeats,role)||trialSeats[role][0]!==shape||
     !trialForms[shape].every(([k,,,,allowed])=>allowed.includes(fields?.[k])))return null;
  const state=run.frames[tick];
  const contact=state.opening+config.warning+(state.turn===1?30:0);
  const first=contact-config.guard;
  const guard=fields.window==='Saved window'?config.guard:parseInt(fields.window,10);
  const press={
    'First valid tick':first,'Final valid tick':contact-1,'Last early tick':first-1,
    'Recorded attempt':state.shield<0?null:state.opening+state.shield
  }[fields.press];
  const trial=one(config,run,tick,press,guard);
  const other=fields.check==='Saved window'?one(config,run,tick,press,config.guard):
    one(config,run,tick,fields.check==='No guard'||press===null?null:press+(fields.check==='One tick earlier'?-1:1),guard);
  return {trial,other,matched:trial.result===fields.prediction,fields,
    fixed:contribution.held??[],missing:fields.press==='Recorded attempt'&&state.shield<0,
    distinct:trial.guard!==other.guard||trial.press!==other.press};
}

// Check every supported window against the recorded press. This is local
// simulation using the same rules, not a vote or another model request.
export function guardSweep(config,run,tick){
  const frame=run.frames[tick];
  if(frame.shield<0)return null;
  const press=frame.opening+frame.shield;
  const trials=options.guard[1].map(guard=>one(config,run,tick,press,guard));
  const saved=trials.find(item=>item.guard===config.guard);
  const first=saved.result==='Hit'?trials.find(item=>item.result==='Guarded'):null;
  return {press,trials,help:first?.guard??null,result:saved.result,
    extended:trials.some(item=>item.extended)};
}

export function teamTrials(game,run,tick,details){
  if(details?.entry.plan.key!=='debug'||!details.entry.plan.jobs.some(([id,ask])=>trialShape(id,ask)))return null;
  const items=[];
  for(const thread of details.threads){
    for(const task of thread.tasks){
      const result=evaluateTrial(game.data,run,tick,task.role,task.contribution);
      if(!result)continue;
      items.push({...result,name:task.specialist,task:task.id,mission:thread.mission});
    }
  }
  return {original:game.data.guard,items,sweep:guardSweep(game.data,run,tick)};
}
