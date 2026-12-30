import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {scriptDownload} from './export.mjs';

function invalid(){
  throw new StudioError('Open one script or choose a passage in this project.');
}
function offset(value){
  if(!/^(0|[1-9]\d{0,4})$/u.test(value))invalid();
  return Number(value);
}
export async function serveScreenplays(p,project,root,base,tools){
  const {store,request,response,query,page,reply,render,formData,check}=tools;
  const {screenplays:scripts,manuscript}=store;
  const url=base+'/screenplays';
  response.setHeader('Cache-Control','private, no-store');
  if(request.method==='POST'){
    if(query.size)invalid();
    const {intent,data}=await formData(request,6*1024*1024,['intent','data']);
    let input;
    try{input=JSON.parse(data)}catch{invalid()}
    check();
    if(intent==='save'){
      const id=scripts.save(p,input);
      return reply(response,{path:url+'?script='+id});
    }
    if(intent==='decide'){
      scripts.decide(p,input);
      return reply(response,{path:url+'?script='+input.revision+'#production'});
    }
    invalid();
  }
  if(request.method!=='GET')throw new StudioError('Open a screenplay.',405);
  const id=query.get('script'),format=query.get('export');
  const link=query.has('decision')&&query.has('start')&&query.has('end');
  if(query.size!==Number(id!==null)+Number(format!==null)+(link?3:0)||format!==null&&(!id||link))invalid();
  const current=id===null?null:scripts.open(p,id);
  if(format!==null){
    const file=scriptDownload(current,format);
    check();
    response.setHeader('Content-Disposition','attachment; filename="'+file.filename+'"');
    response.setHeader('Content-Type',file.type+'; charset=utf-8');
    return response.end(Buffer.from(file.body));
  }
  const source=link?manuscript.passage(p,{decision:query.get('decision'),
    start:offset(query.get('start')),end:offset(query.get('end'))}):null;
  if(source?.changed)throw new StudioError('Choose a passage from the current chapter approval.',409);
  const screenplay={current,source,url,versions:scripts.shelf(p),next:randomUUID(),choice:randomUUID(),first:randomUUID()};
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
  return page(response,render({screenplay,base,root,project}));
}
