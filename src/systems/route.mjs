import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

export async function serveSystems([,p,id,before],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const project=store.project(p);
  const from=query.get('from');
  if(query.size&&(id||before||!from||query.size!==1||request.method!=='GET'))
    throw new StudioError('Open a system or choose a crew from this project.');
  if(request.method==='GET'){
    if(before)return reply(response,store.systems.history(p,Number(before)));
    const view=store.systems.view(p,id,from);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; worker-src 'self'");
    return page(response,render({project,...view,requestId:randomUUID()}));
  }
  if(request.method!=='POST'||id||before)throw new StudioError('Save a version from the Systems lab.',405);
  const {data}=await formData(request,128*1024,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check the rules and playthrough.');}
  check();
  const {id:saved}=store.systems.save(p,payload);
  return reply(response,{id:saved},201);
}
