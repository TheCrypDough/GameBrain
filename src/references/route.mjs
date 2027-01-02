import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { downloadReferences,verifyReferences } from './archive.mjs';
import { fileChoices } from './page.mjs';

const assetView=({id,code,name,state,revision,role,file,cue})=>({id,code,name,state,revision,role,file,cue});

function origin(params) {
  const selections=params.has('board')?['board','version','shot']:[];
  if(params.has('move'))selections.push('move');
  if(params.has('copy'))selections.push('copy');
  if(params.has('restore')&&params.has('copy')&&params.has('board')&&!params.has('move'))selections.push('restore','family');
  if(params.size!==selections.length||selections.some(key=>!params.get(key)))
    throw new StudioError('Start with one shot, move or reference set.');
  if(params.has('version')&&!/^[1-9]\d{0,14}$/u.test(params.get('version')))
    throw new StudioError('Choose a storyboard version.');
  return params.has('board')?{board:params.get('board'),shot:params.get('shot'),version:Number(params.get('version'))}:null;
}
function movement(moves,projectId,id) {
  if(!id)return null;
  const {title,version,spec}=moves.get(projectId,id);
  return {id,title,version,spec};
}

export async function referenceRoute([,projectId,id,operation],tools) {
  const {store,libraryFiles,request,response,query,render,formData,page,redirect,check}=tools;
  const project=store.project(projectId),refs=store.references,moves=store.library.moves;
  const root='/studio/projects/'+projectId;
  const base=root+'/content/references';
  const review=key=>redirect(response,base+'/'+key+'#review');
  if((id||request.method!=='GET')&&query.size)throw new StudioError('Open one reference set at a time.');
  if(request.method==='GET'){
    if(!id&&query.size===4&&query.has('codes')){
      const rest=new URLSearchParams(query);
      rest.delete('codes');
      const codes=refs.linkedCodes(projectId,origin(rest),query.get('codes'));
      response.setHeader('Content-Type','application/json');
      return response.end(JSON.stringify({codes}));
    }
    if(!id&&query.size===2&&query.has('entry')&&query.has('revision')){
      const revision=query.get('revision');
      if(!/^[1-9]\d{0,11}$/u.test(revision))throw new StudioError('Choose an asset version.');
      const item=store.assetRegister.exact(projectId,query.get('entry'),Number(revision));
      response.setHeader('Content-Type','application/json');
      return response.end(JSON.stringify(assetView(item)));
    }
    if(!id&&query.size===1&&query.has('rules')){
      const rows=refs.rules(projectId,query.get('rules'));
      response.setHeader('Content-Type','application/json');
      return response.end(JSON.stringify({rules:rows.slice(0,40),more:rows.length>40}));
    }
    if(!id&&query.size===1&&query.get('pins')==='1'){
      response.setHeader('Content-Type','application/json');
      return response.end(JSON.stringify(fileChoices({pins:refs.pins(projectId)})));
    }
    if(operation==='download')return downloadReferences(response,libraryFiles,refs,projectId,id,check);
    if(!operation){
      const saved=id?refs.open(projectId,id):null,copy=query.get('copy');
      let starter=copy?refs.open(projectId,copy):null;
      const anchor=saved?.anchor??origin(query);
      const shot=refs.resolve(projectId,anchor);
      if(query.has('restore'))starter=store.matches.repair(projectId,anchor,starter,query.get('restore'),query.get('family'));
      const move=saved?.move||query.get('move')||starter?.move||null;
      const motion=movement(moves,projectId,move);
      const history=saved?refs.history(projectId,id):[];
      const previous=saved?.parent?refs.open(projectId,saved.parent):null;
      const pins=refs.pins(projectId),available=moves.list(projectId);
      if(motion&&!available.some(m=>m.id===motion.id))available.unshift(motion);
      const choices=available.map(({id,title,version})=>{
        const {frames,fps,shape,actor}=moves.get(projectId,id).spec;
        return {id,title,version,frames,fps,shape,actor};
      });
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; media-src 'self'; img-src 'self'; connect-src 'self'");
      const register=store.assetRegister.list(projectId).map(assetView);
      const linked=refs.linked(projectId,saved??starter??{});
      return page(response,render({project,root,base,saved,starter,anchor,linked,script:refs.origin(projectId,anchor),...shot,choices,move,motion,pins,register,
        history,previous,related:refs.list(projectId,anchor),sets:anchor?refs.list(projectId):[],next:randomUUID(),canCheck:!!libraryFiles}));
    }
  }
  if(request.method==='POST'){
    if(!id){
      const fields=await formData(request,144*1024,['data']);
      check();
      let data;
      try{data=JSON.parse(fields.data)}catch{throw new StudioError('Check this shot and try saving again.')}
      const saved=refs.save(projectId,data);
      return request.headers.accept==='application/json'?
        response.writeHead(201,{'Content-Type':'application/json'}).end(JSON.stringify({id:saved.id})):review(saved.id);
    }
    if(operation==='review'){
      const fields=await formData(request,512,['check','rights','reviewed'],['performance']);
      check();
      await verifyReferences(libraryFiles,refs.ready(projectId,id));
      check();
      refs.review(projectId,id,fields);
      return review(id);
    }
    if(operation==='withdraw'){
      const {check:stamp}=await formData(request,256,['check']);
      check();
      refs.withdraw(projectId,id,stamp);
      return review(id);
    }
  }
  throw new StudioError('Open a saved reference set to continue.',405);
}
