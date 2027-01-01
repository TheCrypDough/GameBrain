import {StudioError} from '../studio-fields.mjs';

// Camera tools share one signed-in render, verification and Library path.
// Only the source adapter knows which saved settings belong to the job.
export async function finishMovie(tools,{p,key,current,find,keep,cut,join,render}){
  const {request,response,store,formData,reply,filmPrinter,libraryFiles}=tools;
  const {action}=await formData(request,64,['action']);
  current();
  if(!libraryFiles)throw new StudioError('Enable the local Library on the Studio host.',409);
  if(!['print','progress','pin','cut'].includes(action)&&!(join&&action==='join'))throw new StudioError('Choose a movie action.');
  if(action==='progress')return reply(response,filmPrinter?.progress(key)??{});
  const saved=find();
  if(saved){
    await libraryFiles.verify(saved);
    current();
    if(action==='pin')store.library.pin(p,saved.asset,saved.id);
    if(action==='cut')cut();
    if(action==='join')await join();
  }else{
    if(action!=='print'||!filmPrinter?.ready||!render)throw new StudioError('Enable local movie rendering and render the shot first.',409);
    await render({key,check:current,save:(file,report)=>libraryFiles.retainGeneratedFiles([file],([copy])=>{
      current();
      return [keep(copy,report)];
    })});
  }
  return reply(response,find());
}
