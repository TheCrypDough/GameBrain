import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {openStudio} from '../../src/studio-store.mjs';
import {createStudioServer} from '../../src/studio-server.mjs';
import {createWebBuilds} from '../../src/web-build.mjs';
import {createLibraryFiles} from '../../src/library-files.mjs';

export const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
export async function stageHost(t,options=()=>({})){
  const s=openStudio(':memory:'),key=randomUUID();
  const tmp=await mkdtemp(join(tmpdir(),'gb-inside-'));
  const builds=join(tmp,'builds'),webBuilds=createWebBuilds({storageDirectory:builds});
  const libraryFiles=createLibraryFiles({storageDirectory:join(tmp,'library')});
  const server=createStudioServer({store:s,accessKey:key,webBuilds,libraryFiles,missionDispatch:false,...options(tmp)}).listen(0,'127.0.0.1');
  let app;
  t.after(async()=>{
    try{await app?.close();}finally{
      server.closeAllConnections();server.close();s.close();
      await rm(tmp,{recursive:true,force:true,maxRetries:4});
    }
  });
  await once(server,'listening');
  const create=()=>s.createProject({title:'Private scene',creator:'Creator',description:'Private notes',media:'film'});
  const p=create(),other=create();
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const base=origin+'/studio/projects/'+p;
  const send=(target,body)=>fetch(target,{method:body?'POST':'GET',redirect:'manual',headers:{origin,cookie,accept:'application/json'},
    ...(body&&{body:new URLSearchParams({data:JSON.stringify(body)})})});
  const launch=async()=>{
    if(app)return app;
    const {chromium}=await import('playwright-core');
    app=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
    return app;
  };
  return {s,p,other,tmp,libraryFiles,builds,base,send,launch,cookie};
}


// Software WebGL can differ by one quantization step at a few edges.
// Compare decoded channels, with a strict bound on peak error and area.
export const sameStagePicture=(view,reference)=>view.evaluate(async(canvas,data)=>{
  const bytes=Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0));
  const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  if(img.width!==canvas.width||img.height!==canvas.height){img.close();return false;}
  const copy=document.createElement('canvas');
  copy.width=canvas.width;copy.height=canvas.height;
  const ctx=copy.getContext('2d',{willReadFrequently:true});
  function pixels(source){
    ctx.drawImage(source,0,0);
    return ctx.getImageData(0,0,copy.width,copy.height).data;
  }
  const a=pixels(img),b=pixels(canvas);
  img.close();
  let changed=0;
  for(let k=0;k<a.length;k++)if(a[k]!==b[k]){
    if(Math.abs(a[k]-b[k])>1||++changed>a.length/10000)return false;
  }
  return true;
},reference);
