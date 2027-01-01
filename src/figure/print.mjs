import {printDrawings} from '../film-print/drawings.mjs';
import {rigModules} from './rig-modules.mjs';
import {shotTime} from './shot.mjs';

export const actorModules=new Map([
  ['/frame.mjs',new URL('./shot-frame.mjs',import.meta.url)],
  ...['shot',...rigModules].map(name=>['/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]),
  ...['look','model'].map(name=>['/cast/'+name+'.mjs',new URL('../cast/'+name+'.mjs',import.meta.url)]),
  ...['three.module.js','three.core.js'].map(name=>['/cast/'+name,new URL('./'+name,import.meta.resolve('three'))])
]);

export function printActor(job,host){
  const {figure,shot}=job.record;
  const {width,height,frames,fps}=shotTime(figure,shot);
  const exposures=Array.from({length:frames},(_,index)=>({index,start:index,end:index+1}));
  return printDrawings(job,host,{modules:actorModules,plan:{figure:{...figure,name:''},shot},width,height,frames,fps,exposures,
    filename:'performance.mp4',webgl:true});
}
