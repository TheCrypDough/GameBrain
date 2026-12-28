import {StudioError} from '../studio-fields.mjs';
import {scenery} from './scenery.mjs';

export async function levelModel(project,id,action,{request,response,libraryFiles,store,formData,reply,check}){
  const download=action==='scenery.glb';
  if(request.method!==(download?'GET':'POST'))throw new StudioError('Use the model controls on the level.',405);
  const take=store.levels.open(project,id),sets=store.library.levelSets;
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The model request ended.',409);
  }
  const prior=sets.source(project,id);
  if(download){
    let bytes;
    if(prior){
      if(!libraryFiles)throw new StudioError('Enable the Library to read this saved model.',409);
      const chunks=[];
      for await(const chunk of libraryFiles.archiveChunks(prior))chunks.push(chunk);
      bytes=Buffer.concat(chunks);
    }else bytes=scenery(take).bytes;
    current();
    response.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Disposition':'attachment; filename="scenery.glb"',
      'Content-Length':bytes.length,'Cache-Control':'private, no-store'});
    return response.end(bytes);
  }
  const {data}=await formData(request,512,['data']);
  let target;
  try{target=JSON.parse(data);}catch{}
  if(!target||target.level!==id||Object.keys(target).length!==1)throw new StudioError('Check the selected version.');
  if(!libraryFiles)throw new StudioError('Enable the Library to keep the model for filming.',409);
  current();
  if(prior){
    await libraryFiles.verify(prior);
    current();
    if(!prior.pinned)store.library.pin(project,prior.asset_id,prior.version);
    return reply(response,{id:prior.version});
  }
  const model=scenery(take);
  const [result]=await libraryFiles.retainGeneratedSet([{filename:'scenery.glb',bytes:model.bytes}],([snapshot])=>{
    current();
    return [sets.keep(project,id,model,snapshot)];
  });
  return reply(response,{id:result.versionId},201);
}
