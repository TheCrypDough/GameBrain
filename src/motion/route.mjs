import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {example,keys,formats,formValues} from './board.mjs';
import {artwork} from './artwork.mjs';

const uuid='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const motionRoute=new RegExp(`^/studio/projects/(${uuid})/content/launch-clips(?:/(${uuid})(?:/(edit|approve|print|progress|receipt))?|/images/(${uuid}))?$`);
const valid=ref=>new RegExp('^'+uuid+'[.]'+uuid+'$').test(ref);
function defaults(project,source){
  if((source?.title||project.title)===example.title)return {...example};
  return {...example,title:(source?.title||project.title).slice(0,44).toWellFormed(),
    brand:project.creator.slice(0,32).toWellFormed(),motif:'orbit',hook:'What happens next?',
    counter:'1',unit:'first look',action:project.media==='film'?'Watch the scene':'Try the game'};
}
export async function serveMotion([,p,id,op,image],tools){
  const {store,request,response,formData,query,check,page,render,filmPrinter,libraryFiles,redirect}=tools;
  const {method}=request;
  const project=store.project(p),studio=store.motion,base='/studio/projects/'+p+'/content/launch-clips';
  const canPrint=!!(filmPrinter?.ready&&filmPrinter?.motion&&libraryFiles);
  const ref=query.get('story');
  if(query.size&&!(method==='GET'&&!id&&!image&&query.size===1&&ref&&valid(ref)))
    throw new StudioError('Choose one approved scene.');
  if(method==='GET'&&image){
    const {type,bytes}=await artwork(studio,p,libraryFiles,image);
    check();
    return response.writeHead(200,{'Content-Type':type,'Content-Length':bytes.length,'Cache-Control':'no-store'}).end(bytes);
  }
  if(method==='GET'&&op==='progress'){
    studio.open(p,id);
    const status=filmPrinter?.progress?.(id)??null;
    return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(status));
  }
  if(method==='GET'&&(!op||op==='edit')){
    const take=id?studio.open(p,id):null;
    if(op==='edit'&&!take.current)throw new StudioError('Reopen the latest version before editing.',409);
    const source=take?.source??studio.storySource(p,ref);
    const before=take?.parent?studio.open(p,take.parent):null;
    const fields=take?formValues(take.plan):defaults(project,source);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; font-src 'self'; connect-src 'self'; media-src 'self'");
    return page(response,render({fields,source,take,before,story:take?.story||ref||'',edit:!id||op==='edit',
      project,base,items:studio.list(p),images:studio.images(p),canPrint,next:randomUUID()}));
  }
  if(method!=='POST'||image)throw new StudioError('Choose a launch clip action.',405);
  if(!id){
    const fields=await formData(request,26000,['id','parent','story',...keys]);
    check();
    const created=studio.save(p,fields);
    return redirect(response,base+'/'+created.id);
  }
  const path=base+'/'+id;
  if(op==='approve'){
    const fields=await formData(request,300,['stamp','number','storyboard','rights']);
    check();
    studio.approve(p,id,fields);
    return redirect(response,path+'#render');
  }
  if(method==='POST'&&op==='receipt'){
    const {version}=await formData(request,90,['version']);
    check();
    const saved=studio.open(p,id);
    const film=saved.films.find(f=>f.versionId===version);
    if(!film)throw new StudioError('Choose an existing launch render.',404);
    const {stamp,width,height,format,sound,frames,fps,fontHash,renderer,runtime,shots,bytes,status,closed,budget,elapsed}=film.report;
    const receipt={type:'gamebrain.launch-receipt',version:1,board:saved.version,stamp,width,height,format,sound,frames,fps,
      fontHash,renderer,host:'local',runtime,bytes,sha256:film.sha256,status,browserClosed:closed,budgetMs:budget,elapsedMs:elapsed,
      inputs:Object.fromEntries(Object.entries(saved.assets).map(([role,a])=>[role,a.sha256])),
      shots:shots.map(({number,input,frames,sha256,reused})=>({number,input,frames,sha256,reused}))};
    response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store',
      'Content-Disposition':'attachment; filename="launch-receipt-v'+saved.version+'.json"'});
    return response.end(JSON.stringify(receipt,null,2));
  }
  if(op==='print'){
    const {stamp,format,sound,confirm}=await formData(request,300,['stamp','format','sound','confirm']);
    const active=()=>{
      check();
      if(response.destroyed)throw new StudioError('Render stopped. Reopen the board to continue.',409);
    };
    active();
    studio.approved(p,id,stamp);
    if(confirm!=='yes'||!Object.hasOwn(formats,format)||!['mix','silent'].includes(sound))
      throw new StudioError('Select a shape and sound option and confirm the local render.');
    if(!canPrint)throw new StudioError('Enable local Chromium and FFmpeg to render the clip.',409);
    await filmPrinter.motion({key:id,stamp,projectId:p,studio,libraryFiles,format,sound,check:active});
    return redirect(response,path+'#out-'+format+'-'+sound);
  }
  throw new StudioError('Choose a launch clip action.',405);
}
