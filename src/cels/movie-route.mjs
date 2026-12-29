import {StudioError} from '../studio-fields.mjs';
import {imageRefs} from '../multiplane/model.mjs';
import {plateFiles} from '../multiplane/image-files.mjs';

export async function forEditor(p,id,{store,request,response,reply,formData,filmPrinter,libraryFiles,check},kind='cel'){
  const plane=kind==='planes',movies=plane?store.planes.movies:store.celMovies;
  const record=plane?store.planes.open(p,id):store.cels.open(p,id);
  if(!libraryFiles)throw new StudioError('Enable the Library on the Studio host.',409);
  const {action}=await formData(request,64,['action']);
  if(!['print','pin','cut'].includes(action))throw new StudioError('Choose a movie action.');
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The desk has disconnected.',409);
  }
  current();
  const saved=movies.find(p,id);
  if(saved){
    await libraryFiles.verify(saved);current();
    if(action==='pin')store.library.pin(p,saved.asset,saved.id);
    if(action==='cut'){
      if(plane)store.content.fromPlanes(p,id);
      else store.content.fromCel(p,id);
    }
  }else{
    if(action!=='print')throw new StudioError('Print this version first.',409);
    if(!filmPrinter?.ready)throw new StudioError('Enable local movie rendering on the Studio host.',409);
    const job={key:kind+'-'+id,record,check:current,
      save:(file,report)=>libraryFiles.retainGeneratedFiles([file],([copy])=>{
        current();
        return [movies.keep(p,id,copy,report)];
      })};
    if(plane){
      const visible=store.planes.forPrint(p,id);
      const photo=await plateFiles(store.planes,p,libraryFiles,imageRefs(visible.shot).map(id=>[id,id]),current);
      await filmPrinter.planes({...job,record:{...visible,photo}});
    }
    else await filmPrinter.cels(job);
  }
  return reply(response,movies.find(p,id));
}
