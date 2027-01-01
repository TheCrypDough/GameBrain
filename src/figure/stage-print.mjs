import {publicSite} from './stage-site.mjs';
import {publicActing} from './stage-acting.mjs';
import {stageLibraries} from './stage-libraries.mjs';
import {plateSettings,pieceSettings,actorSettings} from './stage.mjs';
import {publicStyle,publicShot} from './stage-style.mjs';
import {actorModules} from './print.mjs';
import {printDrawings} from '../film-print/drawings.mjs';

const modules=new Map([...actorModules,...stageLibraries,
  ['/look/profiles.mjs',new URL('../look/profiles.mjs',import.meta.url)],
  ['/environment/sampler.mjs',new URL('../environment-sampler.mjs',import.meta.url)],
  ['/environment-plants.mjs',new URL('../environment-plants.mjs',import.meta.url)],
  ...['plan','grid','surfaces','mesh','canopy','light','traversal'].map(name=>['/landscape/'+name+'.mjs',new URL('../landscape/'+name+'.mjs',import.meta.url)]),
  ...['stage','stage-optics','stage-focus','stage-site','stage-blocking','stage-acting','stage-ground','stage-landscape','stage-cues','signals','speech-shapes','stage-voice','stage-set','stage-dressing','stage-floor','stage-furniture','stage-style','stage-material','stage-photo','stage-model'].map(name=>['/'+name+'.mjs',new URL('./'+name+'.mjs',import.meta.url)]),
  ['/frame.mjs',new URL('./stage-frame.mjs',import.meta.url)]
]);

export async function printStage(job,host){
  const {plan,cast,width,height,frames,fps}=job.record;
  const figures=cast.map(row=>({...row.data,name:''}));
  const exposures=Array.from({length:frames},(_,index)=>({index,start:index,end:index+1}));
  const photo=plan.plate?await job.photo():undefined;
  const model=job.model?await job.model():undefined;
  const {title,sound,cues,site,...settings}=plan;
  const audio=sound||cues?await job.sound():null;
  const picture={...settings,...publicActing(plan,cast.length===2),shots:plan.shots.map(publicShot),...(audio&&{mouths:audio.mouths}),a:actorSettings(plan.a),b:actorSettings(plan.b),
    ...(site&&{site:publicSite(site)}),
    ...(plan.piece&&{piece:pieceSettings(plan.piece)}),...(plan.style&&{style:publicStyle(plan.style)}),...(photo&&{plate:plateSettings(plan.plate)})};
  return printDrawings(job,host,{modules,photo,model,plan:{figures,plan:picture},width,height,frames,fps,exposures,
    filename:'scene.mp4',webgl:true,pcm:audio?.pcm});
}
