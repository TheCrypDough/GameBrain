import {StudioError} from '../studio-fields.mjs';
import {standalone} from '../figure/portable.mjs';
import {formats} from '../cels/model.mjs';
import {plateFiles} from './image-files.mjs';
import {drawingAt} from './model.mjs';
import {directions,readChoice} from './choice.mjs';
import {gameControls} from './play-page.mjs';

const modules=new Map([
  ['/image.mjs',new URL('./image.mjs',import.meta.url)],
  ['/frame.mjs',new URL('./atlas-frame.mjs',import.meta.url)],
  ...['paint','model'].map(name=>['/cels/'+name+'.mjs',new URL('../cels/'+name+'.mjs',import.meta.url)])
]);

export async function printChoices({check,sheets,frames,photo},{browser,env,pageFor}){
  let engine,timer;
  try{
    check();
    const {chromium}=await import('playwright-core');
    engine=await chromium.launch({executablePath:browser,chromiumSandbox:true,timeout:15000,env});
    timer=setTimeout(()=>engine.close().catch(()=>{}),60000);
    const page=await pageFor(engine,{sheets,frames},modules,'image/png',photo);
    const pictures=[];
    let length=0;
    for(let i=0;i<frames.length;i++){
      check();
      const image=await page.evaluate(n=>window.studioFrame(n),i);
      if(!image||(length+=image.length)>48*1024*1024)
        throw new StudioError('Keep the exported layers under 48 MiB. Try fewer drawings.',409);
      pictures.push(image);
    }
    return pictures;
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError('Could not prepare these drawings. Check local Chromium on the Studio host.',409);
  }finally{
    clearTimeout(timer);
    if(engine)await engine.close().catch(()=>{});
  }
}

// Remap private identifiers to local indices. Only exposed poses of visible
// layers leave the project. The playable character can loop while walking.
export async function sceneGame({opening,data,id},desk,p,{filmPrinter,libraryFiles,check}){
  const original=desk.open(p,opening).shot;
  readChoice(data,original);
  const choice={...data,actor:original.layers.slice(0,data.actor).filter(l=>l.visible).length};
  const sheets=[],frames=[],slots=new Map(),plates=new Map(),drawings={};
  let pixels=0;
  function pack(take,start){
    const {shot,drawings:clips}=desk.forPrint(p,take);
    const layers=shot.layers.map((layer,index)=>{
      const source=layer.source;
      if(source.kind==='drawing'){
        const identity=source.cel+'-'+source.channel;
        if(!slots.has(identity)){
          const clip=clips[source.cel];
          const slot=sheets.push({clip,channel:source.channel})-1;
          slots.set(identity,slot);
          drawings[slot]={size:clip.size,fps:clip.fps,poses:clip.poses.map(({hold})=>({hold})),slots:{}};
        }
        const slot=slots.get(identity),clip=clips[source.cel];
        const [w,h]=formats[clip.size],out=drawings[slot].slots;
        const include=pose=>{
          if(pose<0||Object.hasOwn(out,pose))return;
          if(source.channel==='back'&&Object.keys(out).length)out[pose]=Object.values(out)[0];
          else{
            pixels+=w*h;
            if(pixels>48000000)throw new StudioError('This scene has over 48 megapixels of drawings. Use fewer poses or a smaller drawing size.',409);
            out[pose]=frames.push({slot,pose})-1;
          }
        };
        const end=start?data.frame:shot.frames-1;
        for(let i=0;i<=end;i++)include(drawingAt(source,clip,i,shot.fps));
        if(start&&index===choice.actor&&source.mode!=='freeze'){
          for(let pose=0;pose<clip.poses.length;pose++)include(pose);
        }
        layer.source={...source,cel:String(slot)};
      }else if(source.kind==='image'){
        const identity='picture-'+source.version;
        if(!slots.has(identity)){
          const slot=sheets.push({picture:true})-1;
          slots.set(identity,slot);
          plates.set(slot,source.version);
          drawings['picture-'+slot]={picture:frames.push({slot,pose:0})-1};
        }
        layer.source={kind:'image',version:String(slots.get(identity))};
      }
      return {...layer,name:'Layer'};
    });
    return {...shot,name:'Shot',layers};
  }
  const first=pack(opening,true),endings=[];
  for(const side of directions){
    const exit=data[side];
    choice[side]={...exit,take:exit.take===null?null:endings.push(pack(exit.take,false))-1};
  }
  if(frames.length&&!filmPrinter?.ready)
    throw new StudioError('Enable the browser renderer to include your artwork.',409);
  const photo=await plateFiles(desk,p,libraryFiles,plates,check,pixels);
  const pictures=frames.length?await filmPrinter.choices({key:'scene-'+id,check,sheets,frames,photo}):[];
  if(plates.size){
    const pinned=new Set(desk.images(p).map(image=>image.id));
    if([...plates.values()].some(id=>!pinned.has(id)))throw new StudioError('Pin the pictures again before exporting.',409);
  }
  check();
  const payload={first,choice,endings,drawings,pictures};
  return standalone('multiplane',escape=>gameControls(payload,escape));
}
