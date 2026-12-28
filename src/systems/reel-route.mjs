import {randomUUID} from 'node:crypto';
import {finish} from './reel-movie.mjs';
import {StudioError} from '../studio-fields.mjs';

export async function serveReel(p,id,tools){
  const {request,response,store,query,page,renderReel,check,reply,formData}=tools;
  const project=store.project(p),source=store.systems.open(p,id);
  if(!source.steps.length)throw new StudioError('Play a turn and save that version before making a film.',409);
  const reels=store.systemReels;
  if(request.method==='POST'&&query.size===1&&query.has('film'))return finish(p,id,query.get('film'),tools);
  if(request.method==='GET'){
    if(query.size===1&&query.has('before'))return reply(response,reels.list(source,Number(query.get('before'))));
    if(query.size&&!(query.size===1&&query.has('film')))throw new StudioError('Check the selected film.');
    const selected=query.size?reels.open(p,id,query.get('film')):null;
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src 'self'");
    const movie=selected?store.systemMovies.find(p,id,selected.id):null;
    const printing=!!(tools.filmPrinter?.ready&&tools.libraryFiles);
    return page(response,renderReel({project,source,selected,movie,printing,requestId:randomUUID(),
      history:reels.list(source,Number.MAX_SAFE_INTEGER),look:store.looks.current(p)}));
  }
  if(query.size||request.method!=='POST')throw new StudioError('Use the film controls to make a version.',405);
  const {data}=await formData(request,8192,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check your film settings.');}
  check();
  const saved=reels.save(p,id,payload);
  return reply(response,{id:saved.id},201);
}
