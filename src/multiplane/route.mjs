import {StudioError} from '../studio-fields.mjs';
import {forEditor} from '../cels/movie-route.mjs';
import {uuid} from './model.mjs';

export async function servePlanes([,p,id,movie,drawing,before],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const project=store.project(p),desk=store.planes;
  const notes=query.get('notes'),drawingQuery=new URLSearchParams(query);
  drawingQuery.delete('notes');
  if(notes!==null&&(!notes||query.getAll('notes').length!==1||request.method!=='GET'||before||drawing))
    throw new StudioError('Choose a crew from this project.');
  const cel=query.get('cel'),empty=query.get('blank')==='1';
  if(drawingQuery.size&&(request.method!=='GET'||id||drawing||before||drawingQuery.size!==1||!empty&&!uuid(cel)))
    throw new StudioError('Open a saved drawing or a new shot in this project.');
  if(movie){
    if(request.method!=='POST')throw new StudioError('Choose a saved shot to render.',405);
    return forEditor(p,id,tools,'planes');
  }
  if(request.method==='GET'){
    if(before)return reply(response,desk.history(p,Number(before)));
    if(drawing)return reply(response,desk.drawing(p,drawing));
    const view=desk.view(p,id,cel,empty);
    view.review=store.drawingNotes.view(p,'plane',id,notes);
    view.printing=Boolean(tools.libraryFiles&&tools.filmPrinter?.ready);
    view.film=id&&tools.libraryFiles?desk.movies.find(p,id):null;
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self' blob:; media-src 'self'");
    return page(response,render({project,view}));
  }
  if(id||drawing||before||request.method!=='POST')throw new StudioError('Save from Multiplane Studio.',405);
  const {data}=await formData(request,256*1024,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check the shot.');}
  check();
  const {shot,...head}=desk.save(p,payload);
  return reply(response,{...head,request:payload.request});
}
