import {StudioError} from '../studio-fields.mjs';
import {forEditor} from '../cels/movie-route.mjs';
import {uuid,readShot,imageRefs} from './model.mjs';
import {artwork} from '../motion/artwork.mjs';
import {cameraFacts} from './crew-key.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {suggestConnections,suggestedPasses} from '../workspace/connections/suggest.mjs';

function available(desk,p,files){
  return files?desk.images(p).map(({id,title,label,assetId,credit,rights})=>({id,title,label,assetId,credit,rights})):[];
}

export async function servePlanes([,p,id,movie,drawing,before,pictures],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const project=store.project(p),desk=store.planes;
  if(pictures){
    if(request.method!=='GET'||query.size)throw new StudioError('Refresh pictures from the shot.');
    return reply(response,available(desk,p,tools.libraryFiles));
  }
  const notes=query.get('notes'),drawingQuery=new URLSearchParams(query);
  drawingQuery.delete('notes');
  if(notes!==null&&(!notes||query.getAll('notes').length!==1||request.method!=='GET'||before||drawing))
    throw new StudioError('Choose a crew from this project.');
  const cel=query.get('cel'),empty=query.get('blank')==='1';
  if(drawingQuery.size&&(request.method!=='GET'||id||drawing||before||drawingQuery.size!==1||!empty&&!uuid(cel)))
    throw new StudioError('Open a saved drawing or a new shot in this project.');
  if(movie==='crew'){
    if(request.method!=='POST')throw new StudioError('Prepare the crew from the camera controls.',405);
    const {data}=await formData(request,8192,['data']);
    let body;
    try{body=JSON.parse(data);}catch{}
    if(!body||Object.keys(body).length!==(Object.hasOwn(body,'keep')?6:5)||typeof body.question!=='string'||!body.question.trim()||
        !body.question.isWellFormed()||body.question.length>420)throw new StudioError('Describe a change to this shot.');
    const {frame,layer,question,request:token}=body;
    const {shot}=desk.open(p,id);
    let facts;
    try{facts=cameraFacts(shot,frame,layer);}catch(error){throw new StudioError(error.message);}
    if(facts!==body.facts)throw new StudioError('Check this saved shot and frame again.',409);
    const brief=question.trim()+'\n'+facts;
    if(brief.length>420)throw new StudioError('Shorten your direction to fit the frame settings.');
    const rules={
      x:['blender-camera-and-shots-specialist','x','Center horizontally'],
      y:['blender-camera-and-shots-specialist','y','Center vertically'],
      focus:['compositor','focus','Chosen plane'],
      soft:['compositor','blur','Soft 5 px']
    };
    const keep=body.keep===undefined?[]:body.keep;
    if(!Array.isArray(keep)||keep.length>4||new Set(keep).size!==keep.length||
       !keep.every(choice=>typeof choice==='string'&&Object.hasOwn(rules,choice)))
      throw new StudioError('Choose centering or focus for the selected plane.');
    const fixed=keep.map(choice=>rules[choice]);
    const passes=suggestedPasses(suggestConnections(workflows.get('framecamera')));
    check();
    const work=store.workflows.planCamera(p,token,brief,id,frame,layer,passes,fixed);
    return reply(response,{id:work.id,request:token},201);
  }
  if(movie){
    if(request.method!=='POST')throw new StudioError('Choose a saved shot to render.',405);
    return forEditor(p,id,tools,'planes');
  }
  if(request.method==='GET'){
    if(before)return reply(response,desk.history(p,Number(before)));
    if(drawing)return reply(response,desk.drawing(p,drawing));
    if(notes&&!id&&!drawingQuery.size){
      const plan=store.workflows.open(p,notes).plan;
      if(plan.key==='framecamera'&&plan.cameraTake){
        response.writeHead(303,{location:'/studio/projects/'+p+'/multiplane/'+plan.cameraTake+'?notes='+notes});
        return response.end();
      }
    }
    const view=desk.view(p,id,cel,empty);
    view.plates=available(desk,p,tools.libraryFiles);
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
  try{readShot(payload.shot);}catch(error){throw new StudioError(error.message);}
  for(const version of imageRefs(payload.shot)){
    await artwork(desk,p,tools.libraryFiles,version);
    check();
  }
  const {shot,...head}=desk.save(p,payload);
  return reply(response,{...head,request:payload.request});
}
