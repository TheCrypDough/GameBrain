import {printDrawings} from '../film-print/drawings.mjs';

const modules=new Map(['frame','sequence','file','pictures'].map(name=>['/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]));
export function printTake(job,host){
  const {width,height,frames,fps,exposures}=job.time;
  const photo={type:'application/octet-stream',bytes:job.bytes};
  return printDrawings(job,host,{modules,plan:{width,height},photo,width,height,frames,fps,exposures,filename:'stop-motion.mp4'});
}
