import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {filmFields} from '../manuscript/film.mjs';
import {crewOffer} from '../manuscript/crew-route.mjs';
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

export async function serveShort(p,action,tools){
  const {store,request,response,query,formData,check,redirect,reply,page,render}=tools;
  const project=store.project(p),root='/studio/projects/'+p,base=root+'/story-lab';
  const crewId=query.get('crew');
  if(query.size){
    if(action!=='short'||request.method!=='GET'||query.size!==1||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(crewId??''))
      throw new StudioError('Open one film discussion.');
    const {missions}=store;
    missions.sceneCrew.status(p,missions.details(p,crewId),null,true);
  }
  const post=request.method==='POST';
  if(action==='short'&&post){
    const input=await formData(request,44*1024,['id',...filmFields]);
    check();
    const id=store.chapterFilms.saveShort(p,input);
    const location=root+'/content/storyboards/'+id+'/1#film-timing';
    return request.headers.accept==='application/json'?reply(response,{location}):redirect(response,location);
  }
  let seed;
  if(action==='short/open'&&post){
    seed=fromOpening(await formData(request,6000,['opening','clue','openingCut']));
    check();
  }else if(action!=='short'||request.method!=='GET'){
    throw new StudioError('Open the short film desk first.',405);
  }
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
  const offer=crewOffer(p,null,tools,true);
  return page(response,render({short:true,film:true,project,root,base,seed,next:randomUUID(),crewId,offer}));
}
