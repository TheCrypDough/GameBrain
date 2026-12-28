import {StudioError} from '../studio-fields.mjs';

export async function forEditor(p,id,{store,request,response,reply,formData,filmPrinter,libraryFiles,check}){
  const record=store.cels.open(p,id);
  if(!libraryFiles)throw new StudioError('Enable the Library on the Studio host.',409);
  const {action}=await formData(request,64,['action']);
  if(!['print','pin','cut'].includes(action))throw new StudioError('Choose a movie action.');
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The desk has disconnected.',409);
  }
  current();
  const saved=store.celMovies.find(p,id);
  if(saved){
    await libraryFiles.verify(saved);current();
    if(action==='pin')store.library.pin(p,saved.asset,saved.id);
    if(action==='cut')store.content.fromCel(p,id);
  }else{
    if(action!=='print')throw new StudioError('Print this drawing version first.',409);
    if(!filmPrinter?.ready)throw new StudioError('Enable local movie rendering on the Studio host.',409);
    await filmPrinter.cels({key:'cel-'+id,record,check:current,
      save:(file,report)=>libraryFiles.retainGeneratedFiles([file],([copy])=>{
        current();
        return [store.celMovies.keep(p,id,copy,report)];
      })});
  }
  return reply(response,store.celMovies.find(p,id));
}
