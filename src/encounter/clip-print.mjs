import {actorModules} from '../figure/print.mjs';
import {printDrawings} from '../film-print/drawings.mjs';
import {clipAudio} from './clip-sound.mjs';
import {tickAt} from './clip.mjs';

const modules=new Map([
  ...[...actorModules].filter(([key])=>key!=='/frame.mjs')
    .map(([key,file])=>[key.startsWith('/cast/')?key:'/figure'+key,file]),
  ['/figure/signals.mjs',new URL('../figure/signals.mjs',import.meta.url)],
  ...['clip','replay','player','paint','rival','rules'].map(name=>['/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]),
  ['/frame.mjs',new URL('./clip-frame.mjs',import.meta.url)]
]);

export function printHighlight(job,host){
  const {clip,config,figure,data,run,width,height,frames,fps}=job.record;
  const exposures=[];
  for(let i=0;i<frames;i++){
    if(i>0&&tickAt(clip,i)===tickAt(clip,i-1))exposures.at(-1).end++;
    else exposures.push({index:i,start:i,end:i+1});
  }
  const plan={clip,config:{...config,title:''},figure:{...figure,name:''},data};
  const pcm=clip.sound==='none'?undefined:clipAudio(clip,run,config);
  return printDrawings(job,host,{modules,plan,width,height,frames,fps,pcm,exposures,
    filename:'highlight.mp4',webgl:true});
}
