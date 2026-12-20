import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {fields} from './store.mjs';
import {tramFile} from './offline.mjs';
import {readParts} from './probe.mjs';

const uuid='[0-9a-f]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const auditionRoute=new RegExp(`^/studio/projects/(${uuid})/auditions(?:/(${uuid})(?:/(edit|read|export|versions/(${uuid})))?)?$`);
export function auditionDesk(){
  let occupied=false;
  return async ([,p,id,op,version],tools)=>{
    const {store,request,response,query,npcPreview,libraryFiles,formData,active,page,redirect,render}=tools;
    if(query.size)throw new StudioError('Open one character test.');
    const project=store.project(p),lab=store.auditions;
    const root='/studio/projects/'+p,base=root+'/auditions';
    const check=()=>{
      if(!active()||response.destroyed)throw new StudioError('Open a fresh Studio session.',401);
    };
    if(request.method==='GET'&&version){
      const clip=lab.clip(p,id,version);
      if(!libraryFiles)throw new StudioError('Recordings are unavailable.',409);
      return await libraryFiles.serve(request,response,store.library.version(clip.asset_id,version),true);
    }
    if(request.method==='GET'&&(!op||op==='edit')){
      const take=id?lab.open(p,id):null;
      if(op==='edit'&&take.latest!==id)throw new StudioError('Edit the latest pair.',409);
      const edit=!id||op==='edit';
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; media-src 'self'");
      return page(response,render({project,root,base,take,edit,live:!!npcPreview,items:lab.list(p),
        versions:id?lab.history(p,id):[],next:randomUUID(),options:edit?lab.choices(p):undefined}));
    }
    if(request.method==='POST'&&!id){
      const data=await formData(request,9000,fields);
      check();
      const saved=lab.save(p,data);
      return redirect(response,base+'/'+saved.id);
    }
    if(request.method==='POST'&&op==='export'){
      const {consent}=await formData(request,90,['consent']);
      check();
      if(consent!=='captions')throw new StudioError('Confirm the names and dialogue to include.');
      const take=lab.requireCurrent(p,id);
      const html=await tramFile(take.pair);
      check();
      lab.requireCurrent(p,id);
      return response.writeHead(200,{'Content-Type':'application/octet-stream',
        'Content-Disposition':'attachment; filename="gamebrain-tram-v'+take.version+'.html"'}).end(html);
    }
    if(request.method==='POST'&&op==='read'){
      const {id:token,consent}=await formData(request,180,['id','consent']);
      check();
      if(!new RegExp('^'+uuid+'$').test(token)||consent!=='local')throw new StudioError('Confirm a local seven-line reading.');
      const take=lab.requireCurrent(p,id);
      if(!npcPreview)throw new StudioError('Configure local dialogue for this Studio first.',409);
      const link=base+'/'+id+'#reading-'+token;
      if(lab.hasReading(id,token))return redirect(response,link);
      if(occupied)throw new StudioError('A character reading is already running.',409);
      const abort=new AbortController();
      const stop=()=>abort.abort();
      response.once('close',stop);
      const valid=()=>active()&&!response.destroyed&&lab.status(p,id).current;
      occupied=true;
      try{
        const result=await readParts({take,preview:npcPreview,active:valid,signal:abort.signal});
        check();
        lab.record(p,id,token,result);
        return redirect(response,link);
      }finally{
        occupied=false;
        response.off('close',stop);
      }
    }
    throw new StudioError('Choose a character test.',405);
  };
}
