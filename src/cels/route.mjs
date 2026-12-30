import {spriteFor} from '../levels/actor.mjs';
import {fromPiece} from '../production/starters.mjs';
import {drawnStart} from './pitch.mjs';
import {forEditor} from './movie-route.mjs';
import {StudioError} from '../studio-fields.mjs';

export async function serveCels([,p,id,movie,before],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const project=store.project(p);
  if(movie==='sprite'){
    if(request.method!=='GET'||query.size)throw new StudioError('Open an action from the player controls.',405);
    const sprite=await spriteFor(store,p,id);
    check();
    return reply(response,sprite);
  }
  if(movie){
    if(request.method!=='POST'||query.size)throw new StudioError('Choose a saved action to print.',405);
    return forEditor(p,id,tools);
  }
  const from=query.get('from');
  const notes=query.get('notes'),drawingQuery=new URLSearchParams(query);
  drawingQuery.delete('notes');
  if(notes!==null&&(!notes||query.getAll('notes').length!==1||request.method!=='GET'||before))
    throw new StudioError('Choose a crew from this project.');
  if(id&&request.method==='GET'&&query.size===1&&query.has('trySetting'))drawingQuery.delete('trySetting');
  const pitch=!id&&!before&&drawingQuery.size===1&&query.get('idea')==='1';
  const planned=!id&&!before&&query.size===1&&query.has('piece');
  if(drawingQuery.size&&(!from&&!pitch&&!planned||drawingQuery.size!==1||before||request.method!=='GET'))throw new StudioError('Choose an action from this project.');
  if(request.method==='GET'){
    if(before)return reply(response,store.cels.page(p,Number(before)));
    const view=store.cels.view(p,id,from);
    view.review=store.drawingNotes.view(p,'cel',id,notes);
    if(id)view.back=store.production.work.back(p,'drawing',id,query.get('trySetting'));
    if(planned)view.study=fromPiece(store,p,query.get('piece'),'cels');
    else if(pitch)view.study=drawnStart(store.studioIdea(p),project.media);
    view.printing=Boolean(tools.libraryFiles&&tools.filmPrinter?.ready);
    view.film=id&&tools.libraryFiles?store.celMovies.find(p,id):null;
    const look=store.looks.current(p)?.look;
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self' blob:; media-src 'self'");
    return page(response,render({project,view,palette:look?.palette??[]}));
  }
  if(id||before||request.method!=='POST')throw new StudioError('Save from the drawing desk.',405);
  const {data}=await formData(request,3*1024*1024,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check this action.');}
  check();
  const {clip,...head}=store.production.work.keep(p,'drawing',payload,(body,token)=>store.cels.save(p,body,token));
  return reply(response,head);
}
