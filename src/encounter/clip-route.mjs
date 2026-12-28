import {StudioError} from '../studio-fields.mjs';
import {defaultClip} from './clip.mjs';

function parameter(query,name){
  const x=query.get(name);
  if(!query.size)return null;
  if(query.size!==1||!x||!/^(?:0|[1-9]\d{0,14})$/u.test(x))throw new StudioError('Choose a moment in this run.');
  return Number(x);
}
export async function serveHighlight([,p,take,run,id],tools){
  const {request,response,store,query,page,reply,formData,render,check,libraryFiles,filmPrinter}=tools;
  const project=store.project(p),clips=store.highlights;
  const latest=(before)=>clips.history(p,take,run,before);
  const printing=!!(libraryFiles&&filmPrinter?.ready&&filmPrinter.highlight);
  if(request.method==='GET'){
    if(id&&query.size)throw new StudioError('Reopen the saved clip.');
    const origin=id?clips.open(p,take,run,id):clips.source(p,take,run);
    if(query.has('before'))return reply(response,latest(parameter(query,'before')));
    const tick=parameter(query,'tick')??0;
    if(tick>origin.data.last)throw new StudioError('Choose an earlier tick.');
    const {name,no,version,figure,config,data,number}=origin,clip=origin.clip??defaultClip(data.last,tick);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src 'self'; img-src 'self' blob:");
    return page(response,render({project,take,run,id,name,no,version,figure,config,data,number,clip,printing,
      film:id&&libraryFiles?clips.find(p,take,run,id):null,history:latest()}));
  }
  if(request.method!=='POST'||query.size)throw new StudioError('Use the saved clip controls.',405);
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The clip editor disconnected.',409);
  }
  if(!id){
    const {data}=await formData(request,2048,['data']);
    let body;
    try{body=JSON.parse(data);}catch{throw new StudioError('Check the selected range and format.');}
    current();
    return reply(response,{id:clips.save(p,take,run,body)},201);
  }
  const {action}=await formData(request,64,['action']);
  current();
  if(!libraryFiles)throw new StudioError('Enable the private Library on this host.',409);
  if(!['print','progress','pin','cut'].includes(action))throw new StudioError('Choose a valid clip action.');
  const record=clips.open(p,take,run,id),key='highlight-'+id;
  if(action==='progress')return reply(response,filmPrinter?.progress(key)??{});
  const saved=clips.find(p,take,run,id);
  if(saved){
    await libraryFiles.verify(saved);
    current();
    if(action==='pin')store.library.pin(p,saved.asset,saved.id);
    if(action==='cut')store.content.fromHighlight(p,id);
  }else{
    if(action!=='print'||!printing)throw new StudioError('Render the highlight first on a host with movie rendering enabled.',409);
    await filmPrinter.highlight({key,record,check:current,
      save:(file,report)=>libraryFiles.retainGeneratedFiles([file],([copy])=>{
        current();
        return [clips.keep(p,take,run,id,copy,report)];
      })});
  }
  return reply(response,clips.find(p,take,run,id));
}
