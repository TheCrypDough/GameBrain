import {StudioError} from '../studio-fields.mjs';
import {blockPage} from './package.mjs';
import {blockFilm} from './film.mjs';

const uid='[a-f0-9-]{36}';
export const blockRoute=new RegExp(`^/studio/projects/(${uid})/places/(design|${uid})/layout/blocks(?:/(${uid})(?:/(save|${uid})(?:/(render|progress))?)?)?$`);
const media=movie=>movie?'/studio/library/assets/'+movie.asset_id+'/versions/'+movie.id:null;

export async function serveBlocks([,p,key,source,id,action],{store,request,response,check,page,formData,filmPrinter,libraryFiles}){
  if(!source||(id==='save'&&action))throw new StudioError('Choose a layout version.',404);
  const saved=store.library.places.rooms.latest(p,key,source);
  const blocks=store.blocks;
  const job='blocks-'+id;
  response.setHeader('Cache-Control','no-store');
  function json(value,status=200){
    return response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));
  }
  const current=()=>{
    check();
    if(response.destroyed)throw new StudioError('The device disconnected. Reopen the saved set.',409);
  };
  if(request.method==='GET'&&id!=='save'&&action!=='render'){
    const take=id?blocks.open(p,id,source,key):null;
    if(action==='progress')return json(filmPrinter?.progress(job)??null);
    const context={layout:saved.revision,version:take?.version??null,digest:take?.digest??null,
      canPrint:!!(filmPrinter?.ready&&libraryFiles),movie:take?media(blocks.movie(p,take)):null};
    const {policy,html}=await blockPage(saved.plan,{studio:true,record:take?.record,context});
    current();
    response.setHeader('Content-Security-Policy',policy);
    return page(response,html);
  }
  if(request.method!=='POST'||(id!=='save'&&action!=='render'))throw new StudioError('Choose a workshop action.',405);
  try{
    if(id==='save'){
      const {record}=await formData(request,3*1024*1024,['record']);
      current();
      let data;
      try{data=JSON.parse(record);}catch{throw new StudioError('Send a complete block set.');}
      const take=await blocks.save(p,key,source,data,current);
      return json({id:take.id,version:take.version});
    }
    const {digest,confirm}=await formData(request,160,['digest','confirm']);
    current();
    const take=blocks.open(p,id,source,key);
    if(digest!==take.digest)throw new StudioError('Reopen the saved block version.',409);
    if(confirm!=='yes')throw new StudioError('Confirm the private film render before starting.');
    if(!libraryFiles)throw new StudioError('Enable the private Library to save a film.',409);
    const movie=blocks.movie(p,take);
    if(movie){
      try{await libraryFiles.verify(movie);}
      catch{throw new StudioError('Restore the saved movie from a matching Studio backup.',409);}
    }else{
      if(!filmPrinter?.ready)throw new StudioError('Enable Chromium and FFmpeg on the Studio host.',409);
      await filmPrinter.print({key:job,source:'blocks',plan:blockFilm(take.record),check:current,save:(file,report)=>{
        current();
        return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
          current();
          return [blocks.keep(p,take,snapshot,report)];
        });
      }});
    }
    current();
    return json({movie:media(blocks.movie(p,take))});
  }catch(e){
    if(!(e instanceof StudioError)||response.headersSent||response.destroyed)throw e;
    return json({error:e.message},e.status);
  }
}
