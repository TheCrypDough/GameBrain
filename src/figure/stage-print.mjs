import {stageLibraries} from './stage-libraries.mjs';
import {plateSettings,pieceSettings,actorSettings} from './stage.mjs';
import {publicStyle} from './stage-style.mjs';
import {actorModules} from './print.mjs';
import {printDrawings} from '../film-print/drawings.mjs';

const modules=new Map([...actorModules,...stageLibraries,
  ['/look/profiles.mjs',new URL('../look/profiles.mjs',import.meta.url)],
  ...['stage','stage-cues','signals','stage-voice','stage-set','stage-style','stage-material','stage-photo','stage-model'].map(name=>['/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]),
  ['/frame.mjs',new URL('./stage-frame.mjs',import.meta.url)]
]);

export async function printStage(job,host){
  const {plan,cast,width,height,frames,fps}=job.record;
  const figures=cast.map(row=>({...row.data,name:''}));
  const exposures=Array.from({length:frames},(_,index)=>({index,start:index,end:index+1}));
  const photo=plan.plate?await job.photo():undefined;
  const model=job.model?await job.model():undefined;
  const {title,sound,cues,...settings}=plan;
  const audio=sound||cues?await job.sound():null;
  const picture={...settings,...(audio&&{mouths:audio.mouths}),a:actorSettings(plan.a),b:actorSettings(plan.b),
    ...(plan.piece&&{piece:pieceSettings(plan.piece)}),...(plan.style&&{style:publicStyle(plan.style)}),...(photo&&{plate:plateSettings(plan.plate)})};
  return printDrawings(job,host,{modules,photo,model,plan:{figures,plan:picture},width,height,frames,fps,exposures,
    filename:'scene.mp4',webgl:true,pcm:audio?.pcm});
}
