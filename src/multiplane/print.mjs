import {printDrawings} from '../film-print/drawings.mjs';
import {gates,readShot} from './model.mjs';

const modules=new Map([
  ...['frame','model','plates','image'].map(name=>['/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]),
  ...['paint','model'].map(name=>['/cels/'+name+'.mjs',new URL('../cels/'+name+'.mjs',import.meta.url)])
]);

export async function printPlanes(job,host){
  const {shot,drawings,photo}=job.record;
  const {frames,fps,size}=readShot(shot);
  const [width,height]=gates[size];
  const plan={shot:{...shot,name:'Shot',layers:shot.layers.map(layer=>({...layer,name:'Layer'}))},drawings};
  const exposures=Array.from({length:frames},(_,index)=>({index,start:index,end:index+1}));
  return printDrawings(job,host,{modules,plan,width,height,frames,fps,photo,exposures,filename:'multiplane.mp4'});
}
