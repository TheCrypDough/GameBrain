import {StudioError} from '../studio-fields.mjs';
import {backdrop} from './delivery.mjs';
import {ground} from './grade.mjs';

const files=new Map(['renderer','pass','panorama','backdrop-frame'].map(key=>[
  (key==='backdrop-frame'?'/frame':'/'+key)+'.mjs',new URL('./'+key+'.mjs',import.meta.url)
]));

export async function printBackdrop({plan,check},{pageFor,browser,env}){
  const {chromium}=await import('playwright-core');
  let engine,timer,bytes;
  check();
  try{
    engine=await chromium.launch({executablePath:browser,chromiumSandbox:true,timeout:15000,env});
    timer=setTimeout(()=>engine.close().catch(()=>{}),60000);
    const page=await pageFor(engine,plan,files);
    bytes=Buffer.from(await page.evaluate(()=>window.studioFrame(0)),'base64');
    if(bytes.length<64||bytes.length>4194304||bytes.readUInt16BE(0)!==0xffd8||
      bytes.readUInt16BE(bytes.length-2)!==0xffd9)throw Error();
  }catch{
    throw new StudioError('Could not draw this background. Check WebGL on the host and choose a frame that shows the scan.',409);
  }finally{clearTimeout(timer);await engine?.close().catch(()=>{});}
  check();
  return bytes;
}

// Match the horizontal lens to Film stage's 36 mm sensor. The equirectangular
// view is centred on the scan, so undo its pitch before staging. Choose the
// nearest available angle to a 1.70 m performer with a little headroom.
export function startingView(pose,projection,climbs){
  const lens=Math.max(14,Math.min(200,Math.round(18/Math.tan(pose.fov*Math.PI/360))));
  const sphere=projection==='sphere';
  const tilt=sphere?Math.min(45,Math.max(-45,Math.round(-pose.pitch))):0;
  const eye=pose.up-(pose.level??ground(climbs,pose.east,pose.north));
  const distance=1.7*1.45*lens/20.25;
  const target=sphere?Math.asin(Math.max(-1,Math.min(1,(eye-1.7*.59)/distance))):-pose.pitch*Math.PI/180;
  const height=target>.123?'high':target<-.0395?'low':'eye';
  return [projection,lens,height,tilt].join('.');
}

export async function stageView({take,tools,verified}){
  const {request,response,formData,store,check,libraryFiles,filmPrinter,redirect,query}=tools;
  if(query.size||!libraryFiles||!filmPrinter?.backdrop)throw new StudioError('Enable the Library and local renderer on the Studio host.',409);
  const {p,id}=take;
  const fields=await formData(request,512,['review','digest','frame','projection','confirm']);
  const {review,digest,projection}=fields,frame=Number(fields.frame);
  if(!/^(?:0|[1-9]\d{0,3})$/u.test(fields.frame)||frame>=take.report.frames||
    !['flat','sphere'].includes(projection)||fields.confirm!=='yes')throw new StudioError('Choose one saved frame and confirm background rights.');
  function current(){
    check();
    if(response.destroyed)throw new StudioError('Open the camera pass again.',409);
    return store.splatFilms.approved(p,id,review,digest);
  }
  const {pin}=current();
  const {data}=await verified(take);
  const plan=backdrop(take,data,frame,projection);
  const bytes=await filmPrinter.backdrop({plan,key:'backdrop-'+id,check:current});
  if(pin)await libraryFiles.verify(pin);
  current();
  const filename=projection==='sphere'?'scan-panorama.jpg':'scan-still.jpg';
  const [saved]=await libraryFiles.retainGeneratedSet([{bytes,filename}],([snapshot])=>{
    current();
    return [store.library.keepScanView(p,take,pin,frame,snapshot)];
  });
  return redirect(response,'/studio/projects/'+p+'/film-stage?background='+saved.versionId+'&framing='+startingView(plan.images[0],projection,take.plan.climbs));
}
