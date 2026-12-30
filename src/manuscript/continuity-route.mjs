import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

function invalid(){throw new StudioError('Open a reference or select a passage in this project.');}
const number=value=>value!==null&&/^(0|[1-9][0-9]{0,5})$/u.test(value)?Number(value):invalid();
export async function serveContinuity(p,project,root,base,tools){
  const {store,request,response,query,page,reply,redirect,render,formData,check}=tools;
  const book=store.manuscript,desk=book.continuity,url=base+'/continuity';
  if(request.method==='POST'){
    const linked=query.size===1&&query.get('review')==='linked';
    if(query.size&&!linked)invalid();
    const {action,data}=await formData(request,linked?1024*1024:26000,['action','data']);
    let input;
    try{input=JSON.parse(data);}catch{invalid();}
    check();
    if(linked){
      if(action!=='revise')invalid();
      const reference=desk.reviseTogether(p,input);
      return redirect(response,url+'?ref='+reference+'#linked-history');
    }
    if(action==='preview'){
      const preview=desk.preview(p,input?.medium,input?.references);
      if(preview.changed)throw new StudioError('The guidance changed. Review it again in Continuity.',409);
      return reply(response,{words:preview.words,receipt:preview.receipt});
    }
    const id=action==='draft'?desk.save(p,input):action==='decide'?desk.decide(p,input):invalid();
    return redirect(response,url+'?ref='+id+'#reference');
  }
  if(request.method!=='GET')throw new StudioError('Open the continuity desk.',405);
  function chapter(id){
    const {title,body,accepted,latest,version}=book.open(p,id);
    const approval=accepted?.revision===id?accepted.id:null;
    return {id,title,version,body,approval,enabled:!!approval||latest===id};
  }
  const id=query.get('ref'),from=query.get('from'),after=query.get('after');
  if(query.has('trace')){
    if(!id||query.size!==2||query.get('trace')!=='1')invalid();
    response.setHeader('Cache-Control','private, no-store');
    return page(response,render({project,root,base,trace:book.trace(p,id)}));
  }
  let seed=null;
  if(query.has('chapter')&&query.size===1)return reply(response,chapter(query.get('chapter')));
  if(from!==null){
    if(query.size!==3)invalid();
    const start=number(query.get('start')),end=number(query.get('end')),c=chapter(from);
    if(!c.enabled||start<0||end<=start||end>c.body.length||end-start>300||!c.body.slice(start,end).isWellFormed())invalid();
    seed={revision:from,approval:c.approval,start,end,text:c.body.slice(start,end),title:c.title,version:c.version,
      line:c.body.slice(0,start).split('\n').length};
  }else if(query.size!==((after!==null||id!==null)?1:0))invalid();
  const view=desk.desk(p,id);
  response.setHeader('Cache-Control','private, no-store');
  if(after!==null&&!view.active.some(x=>x.pick===after&&!x.issue))invalid();
  const catalog=book.catalog(p);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
  return page(response,render({project,root,base,continuity:{...view,url,seed,catalog,after,
    next:randomUUID(),choice:randomUUID(),batch:randomUUID()}}));
}
