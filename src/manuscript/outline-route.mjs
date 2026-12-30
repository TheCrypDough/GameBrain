import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {writerChoices} from './writer-route.mjs';
import {maxChapters} from './reading-copy.mjs';

const wrong=()=>{throw new StudioError('Open one outline and choose a saved version to compare.');};

export async function serveOutlines(p,project,root,base,tools){
  const {store,request,response,query,page,reply,render,formData,check}=tools;
  const book=store.manuscript,{outlines}=book;
  const url=base+'/outlines';
  if(request.method==='POST'){
    if(query.size)wrong();
    const {data}=await formData(request,4*1024*1024,['data']);
    let input;
    try{input=JSON.parse(data);}catch{wrong();}
    check();
    const saved=outlines.save(p,input,store.missions.writerRoom.linkOrder);
    return reply(response,{path:url+'?plan='+saved});
  }
  if(request.method!=='GET')throw new StudioError('Open a saved outline.',405);
  const id=query.get('plan'),other=query.get('against');
  if(query.size!==Number(id!==null)+Number(other!==null)||other!==null&&(!id||other===id))wrong();
  const current=id===null?null:outlines.open(p,id);
  const compare=other===null?null:outlines.open(p,other);
  const {active}=book.continuity.desk(p,null);
  const selected=new Map(active.map(x=>[x.pick,x]));
  // This view needs the link and its label, not the passage or private notes.
  const links=active.filter(x=>x.revision&&(x.issue||x.follows)).map(x=>{
    const parent=selected.get(x.follows);
    return {ref:x.id,revision:x.revision,name:x.name,medium:x.medium,issue:x.issue,
      before:parent?.revision,needs:parent?.name};
  });
  const guidance=active.map(({pick,id,version,name,medium,issue})=>({pick,id,version,name,medium,issue}));
  const options={next:randomUUID(),limit:maxChapters,url,links,guidance,catalog:book.catalog(p)};
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
  const reading=current?.parent&&outlines.reading(p,id);
  const readers=current?.steps.length>1?writerChoices(p,current.id,'order',tools):null;
  return page(response,render({root,base,project,outline:{current,compare,options,readers,reading,versions:outlines.shelf(p)}}));
}

export function outlineReading(book,p,id){
  const plan=book.outlines.open(p,id);
  const chapters=plan.steps.filter(x=>x.revision).map(x=>({id:x.revision}));
  if(!chapters.length)throw new StudioError('Link a saved chapter to the outline first.');
  // The author supplies a public title on the Reading desk. No private
  // planning title, description, rationale or continuity text travels.
  return {chapters};
}
