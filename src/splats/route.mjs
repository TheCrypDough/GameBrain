import { randomUUID } from 'node:crypto';
import { readMultipartForm } from '../multipart-form.mjs';
import { StudioError } from '../studio-fields.mjs';
import { produce } from './produce.mjs';
import { orrery } from './example.mjs';
import { decode,fileLimit } from './input.mjs';
import { decodeSpz } from './spz.mjs';
import { buildPhoto } from './photo-route.mjs';
import { preview } from './plan.mjs';
import { cameraMatch } from './scan-kit.mjs';
import { stageView } from './backdrop.mjs';
import { playableScan } from './trail-package.mjs';

const uid='[a-f0-9-]{36}';
export const splatRoute=new RegExp(`^/studio/projects/(${uid})/splats(?:/(points|photo|import|${uid})(?:/(review|edit|path[.]json|progress|listen|render|game|blender|backdrop))?)?$`);
const loading=new WeakSet();
const stale=()=>new StudioError('Reopen the same capture and camera pass to continue.',409);
const formKeys=['id','latest','from','key','stamp','plan'];

async function parse(bytes,filename){
  try{return /\.spz$/iu.test(filename)?await decodeSpz(bytes):decode(bytes,filename);}
  catch(e){throw new StudioError(e.message,422);}
}
async function upload(p,{request,store,libraryFiles,check}){
  if(!libraryFiles)throw new StudioError('Enable private Library storage on this host.',409);
  const form=await readMultipartForm(request,{fileLimit,wrongForm:'Choose a file in the capture form.',
    unreadable:'Try one file and a short source credit again.',tooLarge:'Choose a capture up to 64 MiB.'});
  if(form.get('clear')!=='yes')throw new StudioError('Confirm private capture rights before adding a file.');
  const file=form.get('file');
  if(!file?.size||file.size>fileLimit||form.getAll('file').length!==1||!/\.(?:ply|splat|spz)$/iu.test(file.name))
    throw new StudioError('Choose one Gaussian .spz, .splat or binary .ply file up to 64 MiB.');
  const info={};
  for(const key of ['title','credit','rights']){
    if(typeof form.get(key)!=='string'||!form.get(key).trim())throw new StudioError('Include a title, author credit and rights for this source.');
    info[key]=form.get(key).trim();
  }
  check();
  const filename='capture.'+file.name.split('.').at(-1).toLowerCase();
  const bytes=Buffer.from(await file.arrayBuffer());
  await parse(bytes,filename);
  check();
  const [saved]=await libraryFiles.retainGeneratedSet([{bytes,filename}],([snapshot])=>{
    check();
    return [store.library.keepCapture(p,info,snapshot)];
  });
  return saved.versionId;
}

async function model({pin},files){
  if(!pin)return parse(orrery(),'orrery.splat');
  if(!files)throw new StudioError('Enable private Library storage to reopen a capture.',409);
  const bytes=Buffer.alloc(pin.size);
  let at=0;
  for await(const chunk of files.archiveChunks(pin)){
    if(at+chunk.length>pin.size)throw stale();
    bytes.set(chunk,at);
    at+=chunk.length;
  }
  if(at!==pin.size)throw stale();
  return parse(bytes,pin.filename);
}

export async function serveSplats([,p,id,op],tools) {
  const {store,libraryFiles,request,response,formData,page,redirect,query,render,check}=tools;
  const {captures}=store,project=store.project(p);
  const base='/studio/projects/'+p+'/splats';
  const json=(data,name)=>{
    const bytes=Buffer.from(JSON.stringify(data));
    response.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Length':bytes.length,
      ...(name&&{'Content-Disposition':'attachment; filename="'+name+'"'}),'Cache-Control':'no-store'}).end(bytes);
  };
  async function read(operation){
    if(loading.has(store))throw new StudioError('The host is loading another capture. Try again in a moment.',409);
    loading.add(store);
    try{return await operation();}
    finally{loading.delete(store);}
  }
  async function verified({key,stamp}) {
    const input=captures.source(p,key,stamp);
    const data=await read(()=>model(input,libraryFiles));
    check();
    captures.source(p,key,stamp);
    return {data,input};
  }
  if(['progress','listen','render'].includes(op))
    return produce({p,id,op,verified,base,json},tools);
  if(!op&&id==='photo'&&request.method==='POST'){
    const key=await read(()=>buildPhoto(p,tools));
    return redirect(response,base+'?source='+key);
  }
  if(!op&&id==='import'&&request.method==='POST'){
    const key=await read(()=>upload(p,tools));
    return redirect(response,base+'?source='+key);
  }
  if(!op&&id==='points'&&request.method==='GET'){
    const {data}=await verified({key:query.get('source'),stamp:query.get('stamp')});
    const bytes=Buffer.from(data.points.buffer,data.points.byteOffset,data.points.byteLength);
    const use=query.get('color')==='sh'&&data.degree;
    const extra=use?Buffer.from(data.color.buffer,data.color.byteOffset,data.color.byteLength):null;
    response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length+(extra?.length??0),
      'Cache-Control':'no-store','X-Count':String(data.count),'X-Directional':data.directional?'yes':'no',
      'X-Harmonics':use?String(data.degree):'0'});
    if(extra)response.write(bytes);
    response.end(extra??bytes);
    return;
  }
  if(!op&&!id&&request.method==='POST'){
    const fields=await formData(request,160*1024,formKeys,['permissions']);
    const {data}=await verified(fields);
    const take=captures.save(p,fields,data);
    return redirect(response,base+'/'+take.id);
  }
  if(id==='photo'||id==='import'||id==='points')throw new StudioError('Choose a camera action.',405);
  const take=id&&captures.open(p,id);
  if(request.method==='POST'&&op==='blender'){
    if(!tools.scanExport)throw new StudioError('Configure Blender on this Studio host to download a scene.',409);
    return tools.scanExport(take,tools,verified);
  }
  if(request.method==='POST'&&op==='backdrop')return stageView({take,tools,verified});
  if(request.method==='POST'&&op==='game')return playableScan({take,tools,verified});
  if(request.method==='POST'&&op==='review'){
    const fields=await formData(request,8192,['id','previous','digest','decision','frame','note'],['checked']);
    if(fields.decision==='approve')await verified(take);
    check();
    captures.review(p,id,fields);
    return redirect(response,base+'/'+take.id+'?frame='+Number(fields.frame));
  }
  if(request.method==='GET'&&op==='path.json'){
    const {input:{pin}}=await verified(take);
    const {images,contacts}=preview(take.plan);
    return json({format:'GameBrain splat camera 1',fps:24,aspect:[16,9],version:take.version,renderer:take.renderer,
      units:'Metres east, north and up. Right-handed world (east, up, -north). Heading clockwise from north, positive pitch up. Horizontal field of view in degrees.',
      origin:'Rotate to Y up, subtract the center, then multiply by metres per source unit.',
      source:pin?{sha256:pin.sha256,credit:pin.credit,rights:pin.rights}:{example:'The Orrery 1'},
      scale:take.plan.scale,report:take.report,images,contacts},'camera-v'+take.version+'.json');
  }
  if(request.method!=='GET'||op&&op!=='edit')throw new StudioError('Choose a camera action.',405);
  const frame=Math.min(take?.report.frames-1||0,Math.max(0,Math.floor(Number(query.get('frame'))||0)));
  if(take){
    const missing=captures.restore(p,id);
    if(missing.length)return page(response,render({missing,project,work:'camera pass',
      back:'/studio/projects/'+p,retry:base+'/'+id+(op?'/edit':'')+(frame?'?frame='+frame:'')}),409);
  }
  const source=captures.source(p,take?.key??query.get('source')??'orrery',take?.stamp);
  const options=captures.choices(p);
  const starter=!id&&!query.has('source')&&query.has('photo')?store.library.photos.source(p,query.get('photo')):null;
  if(source.pin&&!options.some(v=>v.id===source.key))options.push(source.pin);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; style-src-attr 'none'; img-src 'self'; media-src 'self'; connect-src 'self'");
  const notes=id?captures.notes(p,id):[];
  const match=op==='edit'&&notes[0]?.decision==='approve'?cameraMatch(take):undefined;
  return page(response,render({base,take,match,project,options,source,starter,canImport:!!libraryFiles,canStage:!!(tools.filmPrinter?.ready&&tools.filmPrinter.backdrop&&libraryFiles),canBlend:!!tools.scanExport,
    reconstruction:source.pin?store.library.places.reconstruction.find(p,source.key):null,
    photo:source.pin?store.library.photos.get(p,source.key):null,
    canMake:!!(tools.photoWorker&&libraryFiles),images:tools.photoWorker?store.library.photos.choices(p):[],
    movie:take&&op!=='edit'?store.splatFilms.open(p,id):null,canFilm:!!(tools.filmPrinter?.ready&&libraryFiles),
    versions:captures.list(p),edit:!take||op==='edit',next:randomUUID(),
    frame,
    games:take&&op!=='edit'?captures.games(p,take.id):[],canBuild:!!tools.webBuilds,notes}));
}
