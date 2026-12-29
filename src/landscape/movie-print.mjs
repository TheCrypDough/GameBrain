import {portableDirection} from './direction.mjs';
import {printDrawings} from '../film-print/drawings.mjs';

const modules=new Map([
  ['/figure/stage-material.mjs',new URL('../figure/stage-material.mjs',import.meta.url)],
  ['/look/profiles.mjs',new URL('../look/profiles.mjs',import.meta.url)],
  ['/frame.mjs',new URL('./movie-frame.mjs',import.meta.url)],
  ...['plan','grid','traversal','shots','scene','mesh','light','canopy','surfaces'].map(name=>
    ['/landscape/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]),
  ['/environment/sampler.mjs',new URL('../environment-sampler.mjs',import.meta.url)],
  ['/environment-plants.mjs',new URL('../environment-plants.mjs',import.meta.url)],
  ...['three.module.js','three.core.js'].map(name=>['/cast/'+name,new URL('./'+name,import.meta.resolve('three'))])
]);

export function printLandscape(job,host){
  const {data,width,height,frames,fps}=job.record;
  const {style,player,...geometry}=data;
  const recipe={...geometry,...portableDirection(style)};
  const exposures=Array.from({length:frames},(_,index)=>({index,start:index,end:index+1}));
  return printDrawings(job,host,{modules,plan:{recipe,width,height},width,height,frames,fps,exposures,
    filename:'landscape.mp4',webgl:true});
}
