import {printDrawings} from '../film-print/drawings.mjs';
import {exposures,recipe} from './motion.mjs';

const modules=new Map([['/frame.mjs',new URL('./motion.mjs',import.meta.url)]]);
export async function printTitle(job,host){
  const {move,seconds}=job.record;
  const plan=recipe(move,seconds);
  if(!plan)throw Error('Unknown title motion');
  const photo=await job.photo();
  return printDrawings(job,host,{...plan,modules,plan,photo,exposures:exposures(plan),filename:'title.mp4'});
}
