import {StudioError,required} from '../studio-fields.mjs';

// Only a registered Studio editor supplies the filename, storage adapter
// and offline player. The author supplies the private revision label.
export async function releaseGame(p,id,action,tools,{game,book,filename}){
  const {request,response,store,formData,reply,check,webBuilds}=tools;
  const download=action==='play.html';
  if(request.method!==(download?'GET':'POST'))throw new StudioError('Use the controls on a saved version.',405);
  const saved=book.open(p,id);
  if(download){
    const content=Buffer.from(await game(saved));
    check();
    response.setHeader('Content-Type','text/html; charset=utf-8');
    response.setHeader('Content-Disposition','attachment; filename="'+filename+'"');
    response.setHeader('Content-Length',content.length);
    return response.end(content);
  }
  if(!webBuilds)throw new StudioError('Enable browser builds on this Studio host.',409);
  const {data}=await formData(request,2048,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Give the revision a name.');}
  if(!body||Object.keys(body).length!==1||typeof body.label!=='string'||!body.label.isWellFormed()||/\p{Cc}/u.test(body.label))
    throw new StudioError('Give the revision a short name on one line.');
  const label=required(body.label,'Revision name',80);
  check();
  const prior=book.built(p,id);
  if(prior){
    const previous=store.revisionWebBuild(p,prior);
    if(previous.label!==label)throw new StudioError('This version has a build. Reopen it from the editor.',409);
    await webBuilds.verify(previous.build);
    check();
    return reply(response,{id:prior});
  }
  const content=Buffer.from(await game(saved));
  check();
  const revision=await webBuilds.assemble([{path:'index.html',content}],build=>{
    check();
    return book.build(p,id,label,build);
  });
  return reply(response,{id:revision},201);
}
