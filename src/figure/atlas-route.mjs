import {readAtlas} from './atlas.mjs';
import {StudioError} from '../studio-fields.mjs';

export async function serveAtlas([,p,takeId],tools){
  const {request,response,store,query,formData,page,render,reply,libraryFiles,filmPrinter,check}=tools;
  const project=store.project(p),take=store.actors.open(p,takeId);
  const sheets=store.library.sheets;
  if(query.size)throw new StudioError('Open sprites from your saved take.');
  const canPrint=!!(libraryFiles&&filmPrinter?.ready&&filmPrinter.sprites);
  if(request.method==='GET'){
    const existing=sheets.spriteSheets(p,takeId);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self' blob:");
    return page(response,render({project,take,existing,canPrint}));
  }
  if(request.method!=='POST')throw new StudioError('Use the sprite sheet controls.',405);
  const {data}=await formData(request,1024,['data']);
  let options;
  try{options=readAtlas(JSON.parse(data));}catch{throw new StudioError('Check the selected sprite layout and shading.');}
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The sprite preview has disconnected.',409);
  }
  current();
  if(!libraryFiles)throw new StudioError('Enable the private Library on your Studio host.',409);
  const prior=sheets.spriteSource(p,takeId,options);
  if(prior){
    await libraryFiles.verify(prior.file);
    current();
    if(!prior.file.pinned)store.library.pin(p,prior.file.asset_id,prior.file.id);
    return reply(response,{id:prior.id});
  }
  if(!canPrint)throw new StudioError('Enable local rendering on the Studio host or download a PNG preview.',409);
  const bytes=await filmPrinter.sprites({key:'atlas-'+takeId,figure:take.data,options,check:current});
  current();
  const [kept]=await libraryFiles.retainGeneratedSet([{filename:'player.png',bytes}],([snapshot])=>{
    current();
    return [sheets.keepSprites(p,takeId,options,snapshot)];
  });
  return reply(response,{id:kept.sheet},201);
}
