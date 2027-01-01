import {suggestedPasses,suggestConnections} from '../workspace/connections/suggest.mjs';
import {auditionRoute} from './audition.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {poseBaseline,poseBrief,poseTarget,canDirect} from './pose-focus.mjs';
import {StudioError} from '../studio-fields.mjs';
import {stageProfile,stageStyles,publicStyle} from './stage-style.mjs';
import {downloadActorKit} from './game-kit.mjs';
import {defaultFigure} from './recipe.mjs';
import {capturedGesture} from './retarget.mjs';
import {stageModel} from './stage-glb.mjs';
import {renderGlb} from '../cast/glb-worker.mjs';

// Serialize the relatively expensive binary export on a personal Studio
// host. Viewing, saving, and retrieving settings never need the worker.
let exporting=false;
async function exclusive(create){
  if(exporting)throw new StudioError('Another actor is exporting. Try again shortly.',409);
  exporting=true;
  try{return await create();}finally{exporting=false;}
}

async function download(response,take,check,format,gesture,style){
  const {data}=take,game=!!format;
  return exclusive(async()=>{
    const bytes=await renderGlb({figure:data,game,gesture});
    check();
    if(format==='moves.zip')return await downloadActorKit(response,take,bytes,check,gesture,style);
    response.setHeader('Content-Type','model/gltf-binary');
    response.setHeader('Content-Disposition','attachment; filename="gamebrain-'+(game?'moves':data.motion)+'.glb"');
    response.setHeader('Content-Length',bytes.length);
    return response.end(bytes);
  });
}

async function filmGesture(store,p,take,{model,gesture},libraryFiles,current,playable){
  return exclusive(async()=>{
    const figure={...take.data,motion:'greet',travel:false,name:'Performer'};
    const bytes=await renderGlb({figure,gesture,game:playable,controller:playable});
    current();
    // Verify the same import path the Film Stage monitor will use.
    const {count,firstSeconds,controller}=await stageModel(bytes,playable);
    const seconds=controller?.greet.seconds??firstSeconds;
    if(count!==(playable?6:1)||Math.round(seconds*24)!==gesture.frames)
      throw new StudioError('Could not match this gesture to the Film Stage clock.',409);
    const [pin]=await libraryFiles.retainGeneratedSet([{filename:playable?'gesture-player.glb':'gesture.glb',bytes}],([file])=>{
      current();
      return [store.library.keepGesture(p,take,model,gesture.frames,file)];
    });
    return pin;
  });
}

export async function serveGame([,p,id,model],{request,response,store,query,page,render,check,libraryFiles,redirect,formData}){
  const film=model==='film';
  if(request.method!==(film?'POST':'GET'))throw new StudioError('Open this action from Play your gesture.',405);
  const fitting=query.get('fitting');
  if(query.size&&(film||query.size!==Number(query.has('performance'))+Number(fitting!==null)||
    fitting!==null&&(!fitting||model==='moves.glb')))throw new StudioError('Choose a saved actor.');
  const project=store.project(p),practice=id==='practice';
  const take=practice?{id,name:'Practice actor',created_at:'2000-01-01T00:00:00Z',data:{...defaultFigure,body:'study',motion:'still'}}:
    store.actors.open(p,id);
  // A version in this private link can be older than the current project
  // palette. Only display settings are allowed in a portable player.
  const named=fitting!==null&&Object.hasOwn(stageStyles,fitting);
  const versioned=fitting&&!named?store.looks.open(p,fitting):null;
  const style=fitting?publicStyle(stageProfile(named?fitting:'project',versioned)):null;
  const selection=film?await formData(request,256,['performance'],['moves']):null;
  if(selection?.moves!==undefined&&selection.moves!=='six')throw new StudioError('Choose the gesture or all six moves.');
  const version=film?selection.performance:query.get('performance');
  const current=()=>{
    check();
    if(version)store.library.performanceModel(p,version);
  };
  const capture=version?await capturedGesture(store,p,version,libraryFiles,current):null;
  if(film){
    if(!capture||!libraryFiles.retainGeneratedSet)throw new StudioError('Pin a performance to this project first.',409);
    const pin=await filmGesture(store,p,take,capture,libraryFiles,current,selection.moves==='six');
    return redirect(response,'/studio/projects/'+p+'/film-stage?gesture='+pin.versionId);
  }
  if(model)return download(response,take,current,model,capture?.gesture,style);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; connect-src 'self'");
  const options=libraryFiles?store.library.performances(p):[];
  const palette=versioned??store.looks.current(p);
  const look=palette&&{key:palette.id,version:palette.version,style:publicStyle(stageProfile('project',palette))};
  return page(response,render({project,take,practice,look,style,gesture:capture?.gesture,canFilm:!!libraryFiles?.retainGeneratedSet,
    selected:capture?.model,options,actors:version?store.actors.page(p).rows:[]}));
}

export async function serveFigure([,p,id,model,before],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const project=store.project(p);
  if(model==='audition')return auditionRoute(p,id,{...tools,project});
  const design=query.get('design'),workflow=query.get('from'),fittedFrom=query.get('fit');
  if(query.size&&(request.method!=='GET'||id||before||query.size!==Number(design!==null)+Number(workflow!==null)+Number(fittedFrom!==null))){
    throw new StudioError('Open a performance from your project.');
  }

  if(model==='pose-brief'){
    if(request.method!=='POST')throw new StudioError('Prepare a pose from a saved take.',405);
    const {data}=await formData(request,8192,['data']);
    let body;
    try{body=JSON.parse(data);}catch{}
    const face=body?.crew==='facekey';
    if(!body||Object.keys(body).length!==(face?5:4)||typeof body.question!=='string'||!body.question.trim()||
      !body.question.isWellFormed()||body.question.length>420)throw new StudioError('Describe the pose you want to try.');
    const actor=store.actors.open(p,id);
    let target;
    try{target=poseTarget(actor.data,body.frame);}catch{throw new StudioError('Choose a frame in this take.');}
    const baseline=poseBaseline(actor.data,target);
    if(body.baseline!==baseline||!canDirect(actor.data,target))
      throw new StudioError('Check this saved frame. Select an existing key when all twelve are in use.');
    const brief=poseBrief(baseline,body.question);
    if(brief.length>420)throw new StudioError('Shorten the direction to fit your frame settings.');
    const passes=suggestedPasses(suggestConnections(workflows.get(face?'facekey':'posecrew')));
    check();
    const work=store.workflows.planPose(p,body.request,brief,id,body.frame,passes,face);
    return reply(response,{id:work.id,request:body.request},201);
  }
  if(request.method==='GET'){
    if(before)return reply(response,store.actors.page(p,Number(before)));
    if(model)return download(response,store.actors.open(p,id),check);
    const view=store.actors.view(p,id,design,workflow,fittedFrom);
    if(!view.audition){
      const record=store.looks.current(p);
      if(record)view.fitLook={id:record.id,primary:record.look.primary,palette:record.look.palette,grade:record.look.grade,version:record.version};
    }
    if(view.saved)view.destinations=store.production.cast.destinations(p,view.crew?.auditionPiece);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self' blob:");
    return page(response,render({project,view}));
  }
  if(request.method!=='POST'||id||before)throw new StudioError('Use Performance Studio to save a take.',405);
  const {data}=await formData(request,24576,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Check the performance settings.');}
  check();
  const saved=store.actors.save(p,body);
  return reply(response,{id:saved.id,version:saved.version},201);
}
