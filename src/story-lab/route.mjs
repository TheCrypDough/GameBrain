import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {sceneFields,rubric} from './scene.mjs';
import {offlineScene,offlineDesk} from './portable.mjs';
import {blankOpening} from './first-template.mjs';
export {offlineScene,sceneModules} from './portable.mjs';
import {filmPlan,filmCaptions} from './film.mjs';
import {directLocation,hasSetGeometry} from './location.mjs';
import {borrowedHour,tideMarks} from './borrowed-hour.mjs';
import {morningPreview,keepMorning} from './next-morning.mjs';
import {serveDirectorCue} from '../director/story-route.mjs';
import {serveJoinedFilms} from './join-films.mjs';
import {serveMoment} from './moment.mjs';
import {serveShort} from './short.mjs';
import {serveOpeningFilm} from './first-film-route.mjs';
import {sceneTrial} from '../manuscript/scene-trial.mjs';
import {serveCrew} from '../manuscript/crew-route.mjs';
import {makeStoryMovie,movieReply} from './movie.mjs';
import {serveCut,serveScreen,openingMark,referenceFilm} from './cut-route.mjs';
import {servePaths} from './paths-route.mjs';
import {serveRouteFilm} from './route-film-route.mjs';

const id='[0-9a-f]{8}(?:-[a-f0-9]{4}){3}-[0-9a-f]{12}';
const editorExports=['godot','three','unity','unreal','blender'];
export const storyLabRoute=new RegExp(`^/studio/projects/(${id})/story-lab(?:/(new|director-cue|tide|morning|moment|moment/crew|moment/film|short|short/open|short/pair|short/crew|desk)|/(${id})(?:/(edit|review|director-cue|board|export|${editorExports.join('|')}|render|progress|playable|cut|screen|join|path-film|paths|transition|movie-progress|place|captions|location))?)?$`);

function input({id,parent,fact,...scene}){
  for(const [key,[,rule]] of Object.entries(sceneFields))if(Array.isArray(rule)){
    if(!/^(?:0|[1-9]\d{0,3})$/u.test(scene[key]))throw new StudioError('Use whole frame numbers.');
    scene[key]=Number(scene[key]);
  }
  if(fact&&fact!=='none'&&!/^[a-f0-9-]{36}\.[1-9]\d{0,14}$/u.test(fact))throw new StudioError('Choose a current fact.');
  return {id,parent:parent||null,fact:!fact||fact==='none'?null:{id:fact.split('.')[0],version:Number(fact.split('.')[1])},scene};
}

export async function serveStoryLab([,p,blank,id,op],tools){
  if(blank==='director-cue'||op==='director-cue')return serveDirectorCue(p,id,tools);
  if(blank==='moment')return serveMoment(p,tools);
  if(blank==='short'||blank==='short/open'||blank==='short/pair')return serveShort(p,blank,tools);
  if(blank==='moment/film')return serveOpeningFilm(p,tools);
  if(blank==='moment/crew')return serveCrew(p,null,null,tools,false);
  if(blank==='short/crew')return serveCrew(p,null,null,tools,true);
  if(op==='join')return serveJoinedFilms(p,id,tools);
  if(op==='cut')return serveCut(p,id,tools);
  if(op==='screen')return serveScreen(p,id,tools);
  if(op==='path-film')return serveRouteFilm(p,id,tools);
  if(op==='paths'||op==='transition')return servePaths(p,id,tools,op);
  const {store,request,response,query,formData,check,redirect,page,render,filmPrinter,libraryFiles}=tools;
  const project=store.project(p),lab=store.storyLab;
  const root='/studio/projects/'+p,base=root+'/story-lab';
  const notes=id&&(!op||op==='edit')&&query.has('discussion');
  const marked=id&&query.size===1&&query.has('opening')&&
    (request.method==='GET'&&(!op||op==='edit')||request.method==='POST'&&['edit','review','location'].includes(op));
  const whatIf=id&&op==='edit'&&query.size===1&&query.has('whatIf');
  if(query.size&&!marked&&!whatIf&&!(request.method==='GET'&&query.size===1&&(notes||blank==='new'&&query.has('fact'))))
    throw new StudioError('Open a single take.');
  if(blank==='desk'){
    if(request.method!=='POST')throw new StudioError('Download the blank desk from the idea rehearsal.',405);
    const {kind}=await formData(request,32,['kind']);
    if(!['blank','opening'].includes(kind))throw new StudioError('Choose a blank desk.');
    check();
    const bytes=kind==='opening'?await blankOpening():await offlineDesk();
    const name=kind==='opening'?'gamebrain-opening.html':'gamebrain-desk.html';
    check();
    return response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
      'Content-Disposition':'attachment; filename="'+name+'"','Content-Length':bytes.length}).end(bytes);
  }
  if(blank==='morning'){
    if(request.method==='GET'){
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
      const morning=morningPreview();
      return page(response,render({base,project,morning,ids:morning.scenes.map(()=>randomUUID())}));
    }
    if(request.method!=='POST')throw new StudioError('Open the story before saving a scene.',405);
    const fields=await formData(request,128,['id','part']);
    check();
    const saved=keepMorning(lab,p,fields);
    return redirect(response,base+'/'+saved.id);
  }
  if(blank==='tide'){
    if(request.method==='GET'){
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
      const sample={scene:borrowedHour,location:directLocation(store.library.places.rooms,p,tideMarks)};
      return page(response,render({base,project,sample,items:lab.list(p),next:randomUUID()}));
    }
    if(request.method!=='POST')throw new StudioError('Open the example before saving a copy.',405);
    const {id:take}=await formData(request,100,['id']);
    check();
    const saved=lab.save(p,{id:take,parent:null,fact:null,scene:borrowedHour},tideMarks);
    return redirect(response,base+'/'+saved.id);
  }
  const canPrint=Boolean(filmPrinter?.ready&&libraryFiles);
  const canMakeMovie=Boolean(filmPrinter?.ready&&tools.webBuilds);
  if(request.method==='GET'&&(op==='progress'||op==='movie-progress')){
    const take=lab.open(p,id);
    const progress=filmPrinter?.progress(op==='progress'?take.id:take.id+'/playable')||null;
    return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(progress));
  }
  if(request.method==='GET'&&op==='captions'){
    const take=lab.open(p,id);
    lab.approved(p,id,take.print?.review);
    const data=filmCaptions(filmPlan(take.scene,take.location));
    return response.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8',
      'Content-Disposition':'attachment; filename="story-film-v'+take.version+'.vtt"'}).end(data);
  }
  if(request.method==='GET'&&(!op||op==='edit')){
    const take=id?lab.open(p,id):null;
    const trial=whatIf?sceneTrial(store.manuscript,p,id,query.get('whatIf')):null;
    if(trial)response.setHeader('Cache-Control','private, no-store');
    const sources=lab.sources(p);
    const seed=query.has('fact')?sources.find(f=>f.id+'.'+f.version===query.get('fact')):null;
    if(query.has('fact')&&!seed)throw new StudioError('Choose a current fact that applies to the whole project in film and play.',409);
    if(op==='edit'&&take.latest!==id)throw new StudioError('Revise the most recent take.',409);
    if(op==='edit'&&take.passage?.changed)throw new StudioError('Choose an approved passage for a new take first.',409);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; media-src 'self'; connect-src 'self'");
    const canPlace=take?.print&&take.print.review===take.reviews[0]?.id&&take.status==='approved'&&
      filmPlan(take.scene,take.location).canPlace&&(!take.board||store.storyboards.get(p,take.board.id).version===1);
    const discussion=take?lab.discussion(p,take,query.get('discussion')):null;
    const movie=take?.reviews[0]&&store.storyMovies.find(p,id,take.reviews[0].id);
    return page(response,render({base,project,canPrint,canPlace,canBlend:!!tools.cutExporter.canBlend,items:lab.list(p),take,edit:!take||op==='edit',blank,discussion,trial,
      filmRef:marked?referenceFilm(store,p,query.get('opening'),take):null,
      scriptOrigin:take?lab.scriptOrigin(p,take):null,
      stages:take&&!op?store.screenplays.playStages(p,take.id):[],
      movie,canMakeMovie,canSaveBrowser:!!tools.webBuilds,priorChoice:take?lab.continuedFrom(p,take):null,
      quests:id&&!op?lab.games(p,take):[],
      directorLinks:id&&!op?store.directorCues.forTake(p,id):[],
      routeFilms:id&&!op?store.routeFilms.list(p,id):[],
      choiceFilms:id&&!op?store.chapterFilms.forTake(p,id):[],
      laterScenes:id&&!op?store.storyPaths.laterScenes(p,id):[],
      readingChange:take?.parent?store.readingChanges.origin(p,id):null,
      revised:take&&!op&&tools.webBuilds?store.readingChanges.carry(p,take):null,
      sources,seed,history:id?lab.history(p,id):[],next:randomUUID(),locations:id&&!op?lab.locations(p,take?.location?.source):[],
      previous:take?.parent?lab.open(p,take.parent):null}));
  }
  if(request.method==='POST'&&!blank){
    // Keep an opening as a private return address. It never supplies
    // scene fields, changes an approval or becomes a passage pin.
    let suffix=marked?'?opening='+query.get('opening'):'';
    if(marked){
      const {spots}=openingMark(query.get('opening'));
      // A revision may change either action. Keep the films, then let
      // the author place the new actions on the picture again.
      if(spots&&op!=='review')suffix=suffix.slice(0,-spots.length-1);
      if(lab.open(p,id).passage)throw new StudioError('Review adaptations from the approved passage.',409);
    }
    if(whatIf){
      const ref=query.get('whatIf');
      const {receipt,...fields}=await formData(request,100000,['id','parent','fact','receipt',...Object.keys(sceneFields)]);
      check();
      if(fields.parent!==id)throw new StudioError('Revise the take you opened.');
      const saved=lab.save(p,input(fields),undefined,()=>{
        if(sceneTrial(store.manuscript,p,id,ref).receipt!==receipt)
          throw new StudioError('The linked guidance changed. Open it again before saving another take.',409);
      });
      if(request.headers.accept==='application/json')
        return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({id:saved.id}));
      return redirect(response,base+'/'+saved.id);
    }
    if(!id||marked&&op==='edit'){
      const fields=await formData(request,100000,['id','parent','fact',...Object.keys(sceneFields)]);
      check();
      if(marked&&fields.parent!==id)throw new StudioError('Revise the take you opened.');
      const saved=lab.save(p,input(fields));
      return redirect(response,base+'/'+saved.id+suffix);
    }
    if(op==='location'){
      // A removal sends only id and source. directLocation validates the
      // complete, mutually exclusive shapes for removal and for staging.
      const staging=await formData(request,900,['id','source'],['light','control','left','right','event']);
      check();
      const saved=lab.direct(p,id,staging);
      if(request.headers.accept==='application/json')
        return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({id:saved.id}));
      return redirect(response,base+'/'+saved.id+suffix);
    }
    if(op==='review'){
      const {id:reviewId,prior,note,decision,...answers}=await formData(request,9600,
        ['id','prior','note','decision',...Object.keys(rubric)]);
      check();
      lab.review(p,id,{id:reviewId,prior:prior||null,note,decision,answers});
      return redirect(response,base+'/'+id+suffix+'#review');
    }
    if(['board','export',...editorExports,'render','playable','place'].includes(op)){
      const {review}=await formData(request,120,['review']);
      const current=()=>{
        check();
        if(response.destroyed)throw new StudioError('The client disconnected. Open the scene again.',409);
        return lab.approved(p,id,review);
      };
      const saved=current();
      if(op==='playable'){
        if(!canMakeMovie)throw new StudioError('Enable local rendering and browser build storage on this host.',409);
        return movieReply(tools,async()=>{
          const revision=store.storyMovies.find(p,id,review)??await makeStoryMovie({take:saved,filmPrinter,
            webBuilds:tools.webBuilds,check:current,save:build=>store.storyMovies.save(p,id,review,build)});
          current();
          return root+'/revisions/'+revision+'/play';
        });
      }
      if(editorExports.includes(op)){
        if(!hasSetGeometry(saved.location))throw new StudioError('Stage the scene with a wall, floor or furnishing and approve that take first.',409);
        return tools.cutExporter.scene({response,saved,recheck:current,engine:op});
      }
      if(op==='render'){
        if(!canPrint)throw new StudioError('Enable Chromium and local film rendering on this host.',409);
        if(saved.print?.review!==review){
          const plan=filmPlan(saved.scene,saved.location);
          await filmPrinter.print({key:id,plan,check:current,save:(file,report)=>{
            current();
            return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
              current();
              return [lab.print(p,id,review,snapshot,report)];
            });
          }});
        }
        return redirect(response,base+'/'+id+'#film');
      }
      if(op==='place'){
        const film=saved.print;
        if(!film?.pinned||film.review!==review||!libraryFiles)throw new StudioError('Check the approved pinned film before placing it.',409);
        await libraryFiles.verify({id:film.versionId,sha256:film.sha256,size:film.size});
        current();
        const board=lab.place(p,id,review);
        return redirect(response,root+'/content/storyboards/'+board.id+'/'+board.version);
      }
      if(op==='board'){
        const board=lab.board(p,id);
        return redirect(response,root+'/content/storyboards/'+board.id+'/1');
      }
      const bytes=await offlineScene(saved.scene,saved.location);
      current();
      return response.writeHead(200,{'Content-Type':'application/octet-stream',
        'Content-Disposition':'attachment; filename="gamebrain-story-v'+saved.version+'.html"'}).end(bytes);
    }
  }
  throw new StudioError('Choose a saved scene.',405);
}
