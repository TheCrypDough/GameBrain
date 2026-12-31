import {StudioError} from '../studio-fields.mjs';
import {seats} from '../workspace/sequence.mjs';
import {suggestedPasses} from '../workspace/connections/suggest.mjs';

export function crewReport({entry,threads},expected,proposal){
  const {plan}=entry;
  if(plan.key!==expected.key||plan.lead!==expected.lead||!plan.sequence||
    JSON.stringify(plan.jobs)!==JSON.stringify(expected.jobs)||
    JSON.stringify(suggestedPasses(plan.sequence))!==JSON.stringify(expected.passes))
    throw new StudioError('Open the original team assignment.',409);
  const team=seats(expected);
  // Never stitch incomplete replies or later independent edits together.
  const run=threads.find(r=>r.mission&&r.connected?.jobs&&r.state==='ready'&&
    r.tasks.length===team.length+1&&r.tasks.every(t=>t.state==='completed')&&
    team.every(({id,shape},i)=>{
      const task=r.tasks[i+1];
      return task.role===id&&task.contribution?.shape===shape&&
        (task.sources?.length??0)===plan.sequence[i].read.length;
    }));
  if(!run)return {ready:false};
  const value=(role,key)=>run.tasks.find(t=>t.role===role).contribution.fields[key];
  return {ready:true,mission:run.mission,...proposal(value),notes:team.map(({id,name,fields},i)=>{
    const task=run.tasks[i+1];
    return {role:id,name,notes:fields.map(([key,label])=>[label,task.contribution.fields[key]])};
  })};
}
