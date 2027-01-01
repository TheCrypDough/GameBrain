import {readFile} from 'node:fs/promises';
import {shotOrder} from './shot-brief.mjs';
import {StudioError} from '../studio-fields.mjs';
import {installedPose,poseComponent} from './pose-tools.mjs';

const worker=await readFile(new URL('./pose-worker.mjs',import.meta.url));
export async function servePose([,p,file],{store,request,response,query,formData,performanceFit,libraryFiles,check,reply,page,render}){
  const project=store.project(p);
  response.setHeader('Cache-Control','private, no-store');
  response.setHeader('Cross-Origin-Resource-Policy','same-origin');
  const order=shotOrder(store,p,query,'capturemove',request.method==='GET'&&!file);
  if(query.size&&!order)throw new StudioError('Open motion capture from your project.',400);
  if(request.method==='GET'){
    const dir=installedPose();
    if(file){
      const isWorker=file==='detect.mjs';
      const bytes=isWorker?worker:await poseComponent(dir,file);
      check();
      if(!bytes)throw new StudioError('Check the local pose tools on the Studio host.',404);
      const type=file.endsWith('.wasm')?'application/wasm':file.endsWith('.task')?'application/octet-stream':
        file.endsWith('.js')||file.endsWith('.mjs')?'text/javascript':'text/plain';
      if(isWorker)response.setHeader('Content-Security-Policy',
        "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'");
      response.writeHead(200,{'Content-Type':type});
      return response.end(bytes);
    }
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; worker-src 'self'; connect-src 'self'; media-src blob:");
    return page(response,render(project,!!dir,!!performanceFit,!!libraryFiles,libraryFiles?store.library.performances(p):[],order));
  }
  if(request.method!=='POST'||file)throw new StudioError('Open the capture page first.',405);
  if(!performanceFit)throw new StudioError('Enable Bloodshot 0.1.1 or 0.1.2 and local FFmpeg on the host.',409);
  const fields=await formData(request,1024*1024,['take','style'],['keep','title']);
  check();
  const result=await performanceFit({store,p,response,fields,check});
  if(result&&!response.destroyed){check();return reply(response,result);}
}
