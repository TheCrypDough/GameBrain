import {cameraRoom,teamReplies} from './detail-team-page.mjs';
import {StudioError} from '../studio-fields.mjs';
import {reviewMoment,sourceChoices} from './review-moment.mjs';
import {shotOrder} from './shot-brief.mjs';
import {playOptions} from './crop-choice.mjs';

// The camera editor can reopen and save a correction without FFmpeg or
// Bloodshot. Rendering and creating a new excerpt still need the host.
const link=(p,take)=>'/studio/projects/'+p+'/content/reframe/'+take.id;
export const savedTake=(p,saved)=>({link:link(p,saved),version:saved.version});

export async function serveCamera([,p,id,operation],{store,runner,request,response,query,libraryFiles,bloodshotPreview,playableClip,formData,check,reply,render,page}){
  const {reframes}=store.library;
  const project=store.project(p);
  response.setHeader('Cache-Control','private, no-store');
  const token=query.get('discussion');
  const order=shotOrder(store,p,query,'reframe',libraryFiles&&!id&&!operation&&request.method==='GET');
  const moment=reviewMoment(store,p,query,libraryFiles&&playableClip&&!id&&!operation&&request.method==='GET');
  if(!libraryFiles||!order&&!moment&&query.size&&(query.size!==1||!token||!id||request.method!=='GET'||(operation==='edit'||operation==='play')))
    throw new StudioError('Open Reframe a shot from Content Studio.');
  if(operation==='play'){
    if(!playableClip)throw new StudioError('Enable local FFmpeg on the Studio host to use a camera take.',409);
    if(request.method==='GET'){
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
        "; script-src 'self'; connect-src 'self'; media-src blob:");
      return page(response,render({project,crop:playOptions(reframes.source(p,id),store.library,p)}));
    }
    if(request.method!=='POST')throw new StudioError('Open a saved take first.',405);
    const fields=await formData(request,32*1024,['start'],['keep']);
    if(!['camera','original','empty'].includes(fields.start))throw new StudioError('Choose a starting path.');
    const result=await playableClip({store,p,response,fields,check,take:id,play:true});
    if(result&&!response.destroyed){check();return reply(response,result);}
    return;
  }
  if(operation==='crew'){
    if(request.method!=='GET')throw new StudioError('Open the camera crew to check replies.',405);
    return reply(response,teamReplies(reframes,p,id,token,reframes.source(p,id)));
  }
  if(!operation&&request.method==='GET'){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src 'self' blob:");
    const shot=id?reframes.open(p,id):null;
    if(token)reframes.discussion(p,id,token);
    const cameraTeam=shot?.pinned?cameraRoom(store,runner,p,id,token):null;
    return page(response,render({project,film:true,shot,cameraTeam,order,takes:reframes.list(p,shot?.source_id),
      choices:shot?store.library.playable.fromTake(p,id):[],
      start:!shot&&playableClip?sourceChoices(store.library,p,moment):null,tracking:!!bloodshotPreview,canStart:!!playableClip}));
  }
  if(id&&operation==='edit'&&request.method==='GET'){
    const {row,media,track,settings}=reframes.source(p,id);
    const chunks=[];
    for await(const chunk of libraryFiles.archiveChunks(media)){
      check();
      chunks.push(chunk);
    }
    check();
    reframes.source(p,id);
    return reply(response,{...track,settings,path:settings.path,title:row.title,movie:Buffer.concat(chunks).toString('base64')});
  }
  if(request.method!=='POST'||operation)throw new StudioError('Open the camera editor to make this change.',405);
  const fields=await formData(request,32*1024,id?[]:['source','frame','rate','length','area','sound','method'],['take','render']);
  if(fields.take!==undefined&&fields.render!==undefined)throw new StudioError('Choose one camera action.');
  if(id&&fields.take!==undefined){
    check();
    await libraryFiles.verify(reframes.source(p,id).media);
    check();
    return reply(response,savedTake(p,reframes.revise(p,id,fields.take,check)));
  }
  if(!playableClip)throw new StudioError('Enable local FFmpeg on the Studio host to prepare a shot.',409);
  if(id&&fields.render===undefined)throw new StudioError('Choose a camera action.');
  const result=await playableClip({store,p,response,fields,check,take:id});
  if(result&&!response.destroyed){check();return reply(response,result);}
}
