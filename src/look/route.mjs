import {StudioError} from '../studio-fields.mjs';

import {settingRequest} from '../workspace/setting-request.mjs';

export const artDirection=settingRequest('lookdev','look');

export async function serveLook([,p,version,entry,before],tools){
  const {request,response,store,libraryFiles,query,page,render,reply,check,formData}=tools;
  const project=store.project(p),book=store.looks;
  if(query.size===1&&query.get('brief')==='1'&&request.method==='POST'&&!version&&!entry&&!before){
    const fields=await formData(request,16*1024,artDirection.keys);
    check();
    const id=artDirection.save(store.workflows,p,fields);
    return reply(response,{id},201);
  }
  if(query.size===1&&query.has('colors')&&request.method==='GET'&&!version&&!entry&&!before){
    const cursor=query.get('colors');
    if(cursor!=='latest'&&!/^[1-9]\d{0,15}$/u.test(cursor))throw new StudioError('Check the saved look list.');
    return reply(response,book.colors(p,cursor==='latest'?null:Number(cursor)));
  }
  const from=query.get('from');
  const fresh=query.get('draft')==='1'&&!version;
  if(query.size&&(!from&&!fresh||query.size!==1||entry||before||request.method!=='GET'))
    throw new StudioError('Open a look from the project.');
  if(request.method==='GET'){
    if(entry)return reply(response,book.inspect(p,entry));
    if(before)return reply(response,book.page(p,Number(before)));
    const view=book.view(p,version);
    if(fresh)view.selected=null;
    const id=from??view.selected?.team?.workflow;
    const crew=id?book.crew(p,id):null;
    const images=libraryFiles?store.coverTrials.options(p):[];
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; worker-src 'self'; connect-src 'self'; img-src 'self' blob:; media-src blob:");
    return page(response,render({project,view,images,crew,from}));
  }
  if(version||entry||before||request.method!=='POST')throw new StudioError('Save as a new look.',405);
  const {data}=await formData(request,16384,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check the visual direction.');}
  check();
  return reply(response,book.save(p,payload));
}
