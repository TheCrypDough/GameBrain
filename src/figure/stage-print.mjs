import {publicStyle} from './stage-style.mjs';
import {actorModules} from './print.mjs';
import {printDrawings} from '../film-print/drawings.mjs';

const modules=new Map([...actorModules,
  ['/look/profiles.mjs',new URL('../look/profiles.mjs',import.meta.url)],
  ...['stage','stage-set','stage-style','stage-material'].map(name=>['/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]),
  ['/frame.mjs',new URL('./stage-frame.mjs',import.meta.url)]
]);

export function printStage(job,host){
  const {plan,cast,width,height,frames,fps}=job.record;
  const figures=cast.map(row=>({...row.data,name:''}));
  const exposures=Array.from({length:frames},(_,index)=>({index,start:index,end:index+1}));
  return printDrawings(job,host,{modules,plan:{figures,plan:plan.style?{...plan,style:publicStyle(plan.style)}:plan},width,height,frames,fps,exposures,
    filename:'scene.mp4',webgl:true});
}
