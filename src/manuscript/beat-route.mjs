import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {chapterLimit} from './store.mjs';
import {writerChoices} from './writer-route.mjs';
import {outlineBeat} from './outline-beat.mjs';

export async function servePlannedDraft(p,id,view,tools){
  const {store,query,request,response,formData,check,reply,render,page}=tools;
  const other=query.get('with'),book=store.manuscript;
  if(query.size!==1)throw new StudioError('Choose one saved beat to write.');
  if(request.method==='POST'){
    const fields=await formData(request,chapterLimit*9+2400,['chapter','plan','fork','title','body']);
    if(!['yes','no'].includes(fields.fork))throw new StudioError('Choose how to keep this draft.');
    check();
    const {chapter,plan}=book.saveBeat(p,id,other,{...fields,fork:fields.fork==='yes'});
    return reply(response,{chapter,plan});
  }
  if(request.method!=='GET')throw new StudioError('Open a saved beat.',405);
  const planned=outlineBeat(book,p,id,other);
  const {step,outline}=planned;
  const chapter=step.revision&&book.open(p,step.revision);
  const room=writerChoices(p,id,other,tools);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
  return page(response,render({...view,planned,chapter,next:randomUUID(),planId:randomUUID(),
    drafts:{first:outline,second:null,room}}));
}
