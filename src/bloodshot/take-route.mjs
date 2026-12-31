import {StudioError} from '../studio-fields.mjs';

// The camera editor can reopen and save a correction without FFmpeg or
// Bloodshot. Rendering and creating a new excerpt still need the host.
const link=(p,take)=>'/studio/projects/'+p+'/content/reframe/'+take.id;
export const savedTake=(p,saved)=>({link:link(p,saved),version:saved.version});

export async function serveCamera([,p,id,operation],{store,request,response,query,libraryFiles,bloodshotPreview,playableClip,formData,check,reply,render,page}){
  const {reframes}=store.library;
  const project=store.project(p);
  response.setHeader('Cache-Control','private, no-store');
  if(query.size||!libraryFiles)throw new StudioError('Open Reframe a shot from Content Studio.');
  if(!operation&&request.method==='GET'){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src 'self' blob:");
    const shot=id?reframes.open(p,id):null;
    return page(response,render({project,film:true,shot,takes:reframes.list(p,shot?.source_id),
      start:!shot&&playableClip?store.library.videoSources(p):null,tracking:!!bloodshotPreview,canStart:!!playableClip}));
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
