import {printDrawings} from '../film-print/drawings.mjs';
import {formats,readClip,exposures} from './model.mjs';

const modules=new Map(['frame','model','paint'].map(name=>['/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]));

export async function printCels(job,host){
  const {clip}=job.record;
  const {poses,frames}=exposures(readClip(clip));
  const {size,back,paper,fps}=clip;
  const [width,height]=formats[size];
  const plan={size,back,paper,poses:clip.poses.map(({ink,paint})=>({ink,paint}))};
  return printDrawings(job,host,{modules,plan,width,height,frames,fps,exposures:poses,filename:'animation.mp4'});
}
