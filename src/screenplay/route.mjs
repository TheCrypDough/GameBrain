import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {scriptTrial} from '../manuscript/scene-trial.mjs';
import {editionSelection,saveSelection} from './selection.mjs';
import {scriptDownload} from './export.mjs';
import {scriptBreakdown} from './breakdown.mjs';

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
    if(intent==='edition'){
      const id=saveSelection(store,p,input);
      return reply(response,{path:url+'?script='+id});
    }
    if(intent==='sequence'){
      const cut=store.content.sequence.assemble(p,input);
      return reply(response,{path:root+'/content/cuts/'+cut});
    }
    if(intent==='try'){
      const {script,trial}=input??{};
      if(!script?.parent||typeof trial?.receipt!=='string'||typeof trial.key!=='string'||typeof trial.ref!=='string')invalid();
      const id=scripts.save(p,script,()=>{
        if(scriptTrial(manuscript,p,script.parent,trial.key,trial.ref,script.fork).receipt!==trial.receipt)
          throw new StudioError('The scene or guidance changed. Keep this tab open and compare the sources again.',409);
      });
      return reply(response,{path:url+'?script='+id});
    }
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
  if(query.has('assets')){
    if(query.size!==1||query.get('assets')!=='1')invalid();
    return reply(response,{assets:store.assetRegister.choices(p)});
  }
  if(query.has('edition')){
    if(query.size!==1)invalid();
    const selection=editionSelection(manuscript,p,query.get('edition'));
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    return page(response,render({screenplay:{selection,url,next:randomUUID()},base,root,project}));
  }
  const id=query.get('script'),format=query.get('export');
  if(query.has('breakdown')){
    if(!id||query.size!==2||!['1','notes'].includes(query.get('breakdown')))invalid();
    const script=scripts.open(p,id),notes=query.get('breakdown')==='notes';
    const breakdown=scriptBreakdown(store.assetRegister,p,script,notes);
    const replies=scripts.breakdownReplies(p,script,notes);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
    return page(response,render({screenplay:{breakdown,replies,url},base,root,project}));
  }
  if(query.has('sequence')){
    if(!id||query.size!==2||query.get('sequence')!=='1')invalid();
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'; media-src 'self'");
    const sequence=store.content.sequence.read(p,id);
    return page(response,render({screenplay:{sequence,url,next:randomUUID()},base,root,project}));
  }
  const link=query.has('decision')&&query.has('start')&&query.has('end');
  const testing=id&&query.has('whatIf')&&query.has('scene')&&!link&&format===null;
  const review=query.has('review')&&id&&format===null&&!link;
  const count=review?1+Number(query.has('discussion')):testing?2:0;
  if(review&&testing||query.size!==count+Number(id!==null)+Number(format!==null)+(link?3:0)||format!==null&&(!id||link))invalid();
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
  const trial=testing?scriptTrial(manuscript,p,id,query.get('scene'),query.get('whatIf')):null;
  const notes=review?scripts.notes(p,current,query.get('review'),query.get('discussion')):null;
  const marks=current?scripts.marks(p,current):[];
  const screenplay={current,source,trial,review:notes,marks,url,versions:scripts.shelf(p),next:randomUUID(),choice:randomUUID(),first:randomUUID()};
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
  return page(response,render({screenplay,base,root,project}));
}
