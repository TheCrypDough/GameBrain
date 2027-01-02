import { photoEntries,referencePhoto } from '../survey/entry.mjs';
import { scanDraft } from '../splats/room.mjs';
import { serveFilm } from './film-route.mjs';
import { StudioError } from '../studio-fields.mjs';

const uid='[a-f0-9-]{36}';
export const roomRoute=new RegExp(`^/studio/projects/(${uid})/places/(design|${uid})/layout(?:/(kit|joins|pair|film|angles|change|reference|sky|camera|${uid})(?:/(${uid})(?:/(keep|reject|revert|mark|ask|progress|cut))?)?)?$`);

export async function serveRoom([,p,key,id,changeId,action],{store,formData,request,response,check,page,redirect,render,renderComparison,layoutExporter,daylightMeter,cameraFit,filmPrinter,libraryFiles,query=new URLSearchParams()}){
  const project=store.project(p),rooms=store.library.places.rooms;
  const base='/studio/projects/'+p+'/places';
  const site=rooms.scope(p,key),path=base+'/'+key+'/layout';
  function data(value,status=200){
    response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));
  }
  if(id==='camera'){
    response.setHeader('Cache-Control','private, no-store');
    try{
      if(request.method!=='POST'||changeId||query.size)throw new StudioError('Match a camera from the room editor.',405);
      if(!cameraFit)throw new StudioError('Enable Bloodshot on the Studio host to match a photo.',409);
      const {alignment}=await formData(request,6144,['alignment']);
      check();
      const camera=await cameraFit({alignment,response,check});
      if(response.destroyed)return;
      check();
      return data({camera});
    }catch(e){
      if(!(e instanceof StudioError)||response.headersSent||response.destroyed)throw e;
      return data({error:e.message},e.status);
    }
  }
  if(id==='sky'){
    response.setHeader('Cache-Control','private, no-store');
    try{
      if(request.method!=='POST'||changeId||query.size)throw new StudioError('Choose a sky from the room editor.',405);
      if(!libraryFiles||!daylightMeter)throw new StudioError('Enable Bloodshot on the Studio host to measure a sky.',409);
      const {version}=await formData(request,512,['version']);
      const daylight=await daylightMeter({store,p,response,version,check});
      if(response.destroyed)return;
      check();return data({daylight});
    }catch(e){
      if(!(e instanceof StudioError)||response.headersSent||response.destroyed)throw e;
      return data({error:e.message},e.status);
    }
  }
  if(id==='reference'){
    response.setHeader('Cache-Control','private, no-store');
    if(!['GET','HEAD'].includes(request.method)||changeId||!libraryFiles)
      throw new StudioError('Open a photo from this layout.',404);
    check();
    return libraryFiles.serve(request,response,referencePhoto(store,p,key,query),true);
  }
  if(id==='angles'){
    response.setHeader('Cache-Control','no-store');
    try{
      if(action)throw new StudioError('Open a photo check.',404);
      if(request.method==='GET'&&changeId){
        const {layout,result}=store.angles.open(p,changeId,key);
        return data({layout,result});
      }
      if(request.method!=='POST'||changeId)throw new StudioError('Choose an aligned layout first.',405);
      if(!layoutExporter?.angles)throw new StudioError('Enable the private Library for a new photo check.',409);
      const fields=await formData(request,512,['source','digest']);
      const result=await layoutExporter.angles({store,p,key,response,fields,check});
      return data({result});
    }catch(e){
      if(!(e instanceof StudioError)||response.headersSent||response.destroyed)throw e;
      return data({error:e.message},e.status);
    }
  }
  if(action==='cut'){
    if(id!=='film'||!changeId||request.method!=='POST'||query.size)
      throw new StudioError('Open a cut from a saved room movie.',405);
    const {at}=await formData(request,512,['at']);
    check();
    if(!/^(0|[1-9]\d{0,2})$/u.test(at))throw new StudioError('Select a frame from the saved movie.');
    const cut=store.content.fromRoomMovie(p,key,changeId,Number(at));
    const {stamp}=store.content.shelf(p,cut);
    // The edit link uses milliseconds. Round up so flooring at 24 fps
    // always lands back on the selected, zero-based movie frame.
    const ms=Math.ceil(Number(at)*1000/24);
    return redirect(response,'/studio/projects/'+p+'/content/cuts/'+cut+'/bloodshot?rate=24#shot-0-'+ms+'-'+stamp);
  }
  if(id==='film'){
    response.setHeader('Cache-Control','no-store');
    try{return await serveFilm({p,key,id:changeId,action,store,request,filmPrinter,data,formData,check});}
    catch(e){if(!(e instanceof StudioError))throw e;return data({error:e.message},e.status);}
  }
  if(action==='ask'||action==='progress')throw new StudioError('Choose a saved movie.',404);
  if(id==='joins'){
    if(action)throw new StudioError('Choose a layout for the second space.',404);
    if(request.method!=='GET')throw new StudioError('Open the layout list.',405);
    response.setHeader('Cache-Control','no-store');
    return data(changeId?rooms.shapes(p,changeId):rooms.partners(p));
  }
  if(changeId&&id!=='change')throw new StudioError('Choose a saved layout.',404);
  const secure=()=>response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; style-src-attr 'none'");
  if(id==='pair'){
    response.setHeader('Cache-Control','no-store');
    if(request.method!=='POST')throw new StudioError('Choose two fitted layouts to combine.',405);
    try{
      if(!layoutExporter?.preview)throw new StudioError('Enable private Library previews on this host.',409);
      const {anchor,intent}=await formData(request,41000,['anchor'],['intent']);
      check();
      if(intent!==undefined){
        if(intent!=='check')throw new StudioError('Choose a doorway check.');
        rooms.pair(p,key,JSON.parse(anchor));
        return data({ready:true});
      }
      return await layoutExporter.preview({rooms,p,key,response,anchor:JSON.parse(anchor),check});
    }catch(e){
      if(e instanceof SyntaxError)return data({error:'Check the doorway references.'},400);
      if(!(e instanceof StudioError)||response.headersSent||response.destroyed)throw e;
      return data({error:e.message},e.status);
    }
  }
  if(id==='kit'){
    if(request.method!=='POST')throw new StudioError('Choose a saved version and export options.',405);
    try{
      if(!layoutExporter)throw new StudioError('Enable the private Library to export a layout.',409);
      const fields=await formData(request,32768,['source','digest','editor','quality','time','scan'],['cleared','credit','partnerCredit','label','coast','sound','confirm']);
      const result=await layoutExporter.download({store,p,key,response,fields,check,filmPrinter});
      if(fields.editor==='film'){
        response.setHeader('Cache-Control','no-store');
        return data({movie:result});
      }
      return result;
    }catch(e){
      if(!(e instanceof StudioError)||response.headersSent||response.destroyed)throw e;
      return data({error:e.message},e.status);
    }
  }
  if(id==='change'){
    if(request.method==='POST'&&!changeId){
      try{
        const {source,job}=await formData(request,8192,['source','job']);
        check();
        const created=rooms.changes.propose(p,key,source,JSON.parse(job));
        return data({url:path+'/change/'+created});
      }catch(e){
        if(e instanceof SyntaxError)return data({error:'Choose one layout change.'},400);
        if(!(e instanceof StudioError))throw e;
        return data({error:e.message},e.status);
      }
    }
    const url=path+'/change/'+changeId;
    if(action==='mark'&&changeId&&request.method==='POST'){
      try{
        const {record}=await formData(request,49152,['record']);
        check();
        return data(rooms.marks.save(p,key,changeId,JSON.parse(record)));
      }catch(error){
        if(error instanceof SyntaxError)return data({error:'Check the marked view.'},400);
        if(!(error instanceof StudioError))throw error;
        return data({error:error.message},error.status);
      }
    }
    if(request.method==='POST'&&changeId&&action){
      const fields=await formData(request,1024,[],['checked']);
      check();
      rooms.changes.decide(p,key,changeId,action,fields.checked==='yes');
      return redirect(response,url);
    }
    if(request.method!=='GET'||!changeId||action)throw new StudioError('Open a saved comparison.',405);
    const {trial,marks}=rooms.marks.comparison(p,key,changeId);
    secure();
    return page(response,renderComparison({project,trial,marks,path:url,base:path}));
  }
  if(request.method==='POST'&&!id){
    try{
      const {parent,record}=await formData(request,2*1024*1024,['parent','record']);
      check();
      if(query.has('scan'))scanDraft(store,p,key,query);
      return data({version:rooms.save(p,key,parent,record),history:rooms.history(p,key)});
    }catch(e){
      if(!(e instanceof StudioError))throw e;
      return data({error:e.message},e.status);
    }
  }
  if(request.method!=='GET')throw new StudioError('Open a room plan.',405);
  if(id)return data(rooms.latest(p,key,id));
  const draft=scanDraft(store,p,key,query);
  if(query.has('floor')&&(query.size!==1||!query.get('floor')))throw new StudioError('Choose the saved floor to edit.');
  const floor=query.has('floor')?rooms.latest(p,key,query.get('floor')):null;
  if(draft)response.setHeader('Cache-Control','private, no-store');
  const version=rooms.latest(p,key),entries=photoEntries(store,p,key,version,query);
  const skies=daylightMeter&&libraryFiles?store.library.skySources(p).map(row=>({
    version:row.version_id,title:row.title,label:row.label
  })):null;
  const pictures=rooms.sources(p,key).map(v=>({pin:v.version,role:v.role,title:v.note||v.title,
    url:'/studio/library/assets/'+v.asset_id+'/versions/'+v.version+'/preview'}));
  secure();
  return page(response,render({site,project,path,canExport:!!layoutExporter,canBlend:!!layoutExporter?.canBlend,canFilm:!!filmPrinter?.ready,films:store.roomMovies.list(p,key),back:site?base+'/'+key:base,changes:rooms.changes.history(p,key),blocks:store.blocks.history(p,key),
    state:{pictures,skies,...(draft&&{draft}),...(floor&&{floor}),canMatch:!!cameraFit,version,entries,history:rooms.history(p,key),practice:!site}}));
}
