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
