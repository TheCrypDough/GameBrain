import {honorsPace} from './held-pace.mjs';
import {StudioError} from '../studio-fields.mjs';
import {readMiniature} from './role.mjs';
import {reviewMove} from './registration.mjs';

const departments=[
  ['styling-specialist','Style',['language','surface','avoid']],
  ['blender-build-specialist','Set',['build','stack','export']],
  ['animator','Animation',['poses','timing','spacing']],
  ['blender-camera-and-shots-specialist','Camera',['camera','keys','clearance']]
];

// Never splice the latest replies from different runs. Each offer carries
// just the stock craft fields of this completed mission, in shooting order.
export function shootingPlans({entry,threads}){
  if(entry.plan.key!=='miniature')throw new StudioError('Choose a miniature assignment for the Light table.',409);
  const proposals=[];
  for(const {mission,tasks,state} of threads){
    if(!mission||state!=='ready'||!tasks.every(t=>t.state==='completed'))continue;
    const seats=departments.map(([id])=>tasks.find(task=>task.role===id&&
      task.contribution?.shape===(id==='animator'?'miniatureMotion':'craft-'+id)));
    if(seats.some(task=>!task))continue;
    const {fps,frames,poses}=readMiniature(seats[2].contribution.fields.timing);
    const pace=entry.plan.pace;
    if(!honorsPace({fps,poses},pace))continue;
    const crew=departments.map(([,label,keys],i)=>{
      const {id,specialist,contribution:c}=seats[i];
      return {label,name:specialist,task:id,fields:keys.map(k=>({value:c.fields[k],fixed:!!c.held?.includes(k)}))};
    });
    proposals.push({mission,fps,frames,poses,crew,...(pace&&{pace}),...reviewMove(entry.plan.brief,{frames},crew)});
  }
  return proposals;
}
export function fromCrew(store,p,from){
  if(!from||!/^[0-9a-f-]{36}$/u.test(from))throw new StudioError('Choose one miniature assignment.');
  const details=store.workflows.details(p,from);
  return {id:from,title:details.entry.plan.title,proposals:shootingPlans(details)};
}
