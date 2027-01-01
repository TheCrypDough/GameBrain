import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {filmFields,pairFields,rehearsalOpening} from '../manuscript/film.mjs';
import {isScriptPath} from '../screenplay/shots.mjs';
import {filmChoice} from './film-choice.mjs';
import {crewOffer} from '../manuscript/crew-route.mjs';
import {cutReviewPath} from './cut-review.mjs';
import {planOpening} from './first-look.mjs';
import {paperFrames,selectedCut} from './sketch.mjs';

// A private copy on the Studio host. Keep the text out of the URL,
// project records, crew discussions and the original desk's save action.
function fromOpening({opening,clue,openingCut}){
  try{
    opening=opening.replace(/\r\n?/gu,'\n');
    clue=clue.replace(/\r\n?/gu,'\n');
    const frames=openingCut?selectedCut(openingCut):paperFrames(opening.trim());
    const plan=planOpening({opening,clue,frames,look:'coast'});
    return {picture1:plan.opening,picture2:plan.clue,frames1:plan.cut,frames2:plan.end-plan.cut};
  }catch{throw new StudioError('Check both lines and the reveal frame in your opening.')}
}

function shortDesk(p,tools,{seed,crewId,ending,fromPair,path,canvas}){
  const {store,response,page,render}=tools;
  const project=store.project(p),root='/studio/projects/'+p,base=root+'/story-lab';
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
  const script=isScriptPath(path)?store.screenplays.film(p,path,true):null;
  const choice=!script&&path&&filmChoice(store.storyLab.open,p,path,true);
  const offer=crewOffer(p,null,tools,true,null,path);
  if(script&&!script.current)offer.blocked='The production decision changed. Return to Screenplays to choose a current scene.';
  if(choice&&!choice.current)offer.blocked='This approval has changed. Open the latest take to direct a new film.';
  return page(response,render({short:true,film:true,project,root,base,seed,next:randomUUID(),crewId,offer,ending,fromPair,choice,script,canvas}));
}

// Make an independent draft from just this approved path. The player
// shows the later consequence at the start of shot 3. Preserve that beat.
export function directEnding(p,tools,{take,cut,format,side,note}){
  const {scene}=take;
  const arm=side==='A'?'left':'right';
  const start=Math.floor(scene.reaction/2);
  const seed={
    format,title:side+' · '+scene[arm].replace(/[\r\n]+/gu,' '),intent:scene[arm+'Value'],
    name1:'Action',picture1:scene[arm],frames1:start,
    name2:'Reaction',picture2:scene[arm+'Reply'],frames2:scene.reaction-start,
    name3:'Consequence',picture3:scene[arm+'Later'],frames3:scene.payoff
  };
  if(note?.original){
    const {format,frames}=note.original;
    Object.assign(seed,{format,frames1:frames[0],frames2:frames[1],frames3:frames[2]});
  }
  const back='/studio/projects/'+p+cutReviewPath(take.id,cut)+'#filmed-endings';
  return shortDesk(p,tools,{seed,ending:{side,back,take:take.version,frame:cut.frame,change:seed.intent,note}});
}

export async function serveShort(p,action,tools){
  const {store,request,response,query,formData,check,redirect,reply}=tools;
  const root='/studio/projects/'+p;
  const crewId=query.get('crew');
  if(query.has('lines')){
    if(query.size!==1||action!=='short'||request.method!=='GET')throw new StudioError('Open only the chosen Canvas lines.');
    return shortDesk(p,tools,{canvas:store.missions.canvasLines(p,query.get('lines'))});
  }
  if(query.has('path')){
    if(query.size!==1||action!=='short'||request.method!=='GET')throw new StudioError('Choose one path to film.');
    const path=query.get('path');
    if(isScriptPath(path))store.screenplays.film(p,path);
    else filmChoice(store.storyLab.open,p,path);
    return shortDesk(p,tools,{path});
  }
  let path;
  if(query.size){
    if(action!=='short'||request.method!=='GET'||query.size!==1||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(crewId??''))
      throw new StudioError('Open one film discussion.');
    const {missions}=store;
    path=missions.sceneCrew.status(p,missions.details(p,crewId),null,true).path;
  }
  const post=request.method==='POST';
  if(action==='short'&&post){
    const {path,...input}=await formData(request,44*1024,['id',...filmFields],['path']);
    check();
    const id=store.chapterFilms.saveShort(p,input,path);
    const location=root+'/content/storyboards/'+id+'/1#film-timing';
    return request.headers.accept==='application/json'?reply(response,{location}):redirect(response,location);
  }
  let seed;
  if(action==='short/pair'&&post){
    const fields=await formData(request,36*1024,pairFields);
    check();
    try{seed=rehearsalOpening(fields)}
    catch(error){throw new StudioError(error.message)}
    return shortDesk(p,tools,{seed,fromPair:true});
  }
  if(action==='short/open'&&post){
    seed=fromOpening(await formData(request,6000,['opening','clue','openingCut']));
    check();
  }else if(action!=='short'||request.method!=='GET'){
    throw new StudioError('Open the short film desk first.',405);
  }
  return shortDesk(p,tools,{seed,crewId,path});
}
