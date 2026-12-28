import {StudioError} from '../studio-fields.mjs';
import {planAtlas} from './atlas.mjs';
import {actorModules} from './print.mjs';

const modules=new Map([...actorModules,['/frame.mjs',new URL('./atlas-frame.mjs',import.meta.url)],
  ['/atlas.mjs',new URL('./atlas.mjs',import.meta.url)]]);

export async function printSprites({figure,options,check},{pageFor,browser,env}){
  const {width,height}=planAtlas(figure,options);
  const {chromium}=await import('playwright-core');
  let engine,timer,bytes;
  check();
  try{
    engine=await chromium.launch({executablePath:browser,chromiumSandbox:true,timeout:15000,env});
    timer=setTimeout(()=>engine.close().catch(()=>{}),60000);
    const page=await pageFor(engine,{figure:{...figure,name:''},options},modules,'image/png');
    bytes=Buffer.from(await page.evaluate(()=>window.studioFrame(0)),'base64');
    if(bytes.length<64||bytes.length>18*1024*1024||bytes.toString('hex',0,8)!=='89504e470d0a1a0a'||
      bytes.readUInt32BE(16)!==width||bytes.readUInt32BE(20)!==height)throw new Error();
  }catch{
    throw new StudioError('The Studio host could not draw this atlas. Check its WebGL 2 browser or download the local preview.',409);
  }finally{clearTimeout(timer);await engine?.close().catch(()=>{});}
  check();
  return bytes;
}
