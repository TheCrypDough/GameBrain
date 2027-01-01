import {StudioError} from '../studio-fields.mjs';
import {png} from '../frames/pixels.mjs';
import {formats,maxDuration,maxShots} from '../figure/stage.mjs';

// A device capture is personal artwork. Never use an owner's pixels as
// evidence of a render, a particular saved version or an approval.
function filmFrame(query,width,height){
  const frame=query.get('frame'),shot=query.get('shot');
  if(query.size!==5||!/^[1-9]\d{0,2}$/u.test(frame)||+frame>maxDuration||
     !/^[1-9]\d?$/u.test(shot)||+shot>maxShots||
     !Object.values(formats).some(([,w,h])=>width===w&&height===h))
    throw new StudioError('Choose a frame from Film stage.');
  return {title:'Film stage · Shot '+shot,label:'Frame '+frame+' · '+width+' × '+height};
}

const games={platformer:'Platformer',stealth:'Stealth',shooter:'First person',quest:'RPG quest',life:'Household',voxel:'Voxel island'};
function levelPhoto(query,width,height){
  const genre=query.get('genre');
  if(query.size!==4||!Object.hasOwn(games,genre)||![width,height].every(n=>Number.isInteger(n)&&n>=16&&n<=2048)||
    width*height>1024*1024)throw new StudioError('Choose a picture from Level Studio.');
  return {title:games[genre]+' · Photo',label:'Level Studio · '+width+' × '+height};
}

export async function captureStill(p,{request,response,query,libraryFiles,store,check}){
  if(request.method!=='POST'||request.headers['content-type']!=='application/octet-stream')
    throw new StudioError('Keep a still from the project preview.',400);
  if(!libraryFiles?.retainGeneratedSet)throw new StudioError('Connect the Studio Library first.',409);
  const width=Number(query.get('w')),height=Number(query.get('h'));
  const source=query.get('source');
  if(!['film','level'].includes(source))throw new StudioError('Choose a Studio preview.');
  const meta=source==='level'?levelPhoto(query,width,height):filmFrame(query,width,height);
  const length=width*height*4;
  const wrong=()=>{throw new StudioError('Keep one full frame from the preview.');};
  if(Number(request.headers['content-length'])!==length)wrong();
  const pixels=Buffer.alloc(length);
  let used=0;
  for await(const part of request.iterator({destroyOnReturn:false})){
    if(used+part.length>length)wrong();
    used+=part.copy(pixels,used);
  }
  if(used!==length)wrong();
  function active(){
    check();
    if(response.destroyed)throw new StudioError('Open the preview again.',409);
  }
  active();
  const bytes=png({width,height},pixels);
  const [picture]=await libraryFiles.retainGeneratedSet([{filename:'studio-frame.png',bytes}],([file])=>{
    active();
    return [store.library.keepDeviceFrame(p,meta,file)];
  });
  return response.writeHead(201,{'Content-Type':'application/json'}).end(JSON.stringify(picture));
}
