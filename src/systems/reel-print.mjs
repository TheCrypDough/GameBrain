import {printDrawings} from '../film-print/drawings.mjs';

const modules=new Map([['/frame.mjs',new URL('./reel-frame.mjs',import.meta.url)]]);
export function printPlaythrough(job,host){
  const {plan}=job.record;
  const {width,height,frames,fps}=plan;
  const exposures=Array.from({length:frames},(_,index)=>({index,start:index,end:index+1}));
  return printDrawings(job,host,{modules,plan,width,height,frames,fps,exposures,filename:'playthrough.mp4'});
}
