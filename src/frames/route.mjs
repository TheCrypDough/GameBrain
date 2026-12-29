import { createHash,randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import {fromCrew} from '../light-table/crew.mjs';
import { downloadSheet } from './export.mjs';
import { exampleSheet,examplePlan } from './example.mjs';
import { png } from './pixels.mjs';
import { reviewKey as selection } from './store.mjs';

const example=exampleSheet();
const sample=png(example,example.pixels);
const hash=data=>createHash('sha256').update(data).digest('hex');
const sampleId=hash(sample);
function parse(data){
  try{return JSON.parse(data)}catch{throw new StudioError('Review the sheet settings and try again.')}
}
export async function serveFrameSheet([,projectId,utility,id,action],tools){
  const {store,libraryFiles,request,response,query,formData,redirect,page,render,sheetWorker,check}=tools;
  const project=store.project(projectId),sheets=store.library.sheets;
  const base='/studio/projects/'+projectId+'/content/frames';
  const json=data=>response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data));
  const animate=utility==='animate'&&request.method==='GET';
  if(query.size&&(animate?query.size!==1||!query.has('from'):
    utility||action||id||query.size!==1||!query.get('source')||request.method!=='GET'))
    throw new StudioError('Choose one project source.');
  if(request.method==='GET'){
    if(utility==='animate'){
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
        "; script-src 'self'; connect-src 'self'");
      return page(response,render({project,animate:true,crew:query.size?fromCrew(store,projectId,query.get('from')):null}));
    }
    if(utility==='example.png')return response.writeHead(200,{'Content-Type':'image/png'}).end(sample);
    if(!utility&&!action){
      const saved=id?sheets.open(projectId,id):null;
      const pins=sheets.pins(projectId),source=query.get('source');
      if(source&&!pins.some(f=>f.id===source))throw new StudioError('Pin the selected file in this project.',409);
      const history=id?sheets.history(projectId,id):[],latest=sheets.list(projectId);
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
        "; script-src 'self'; media-src 'self'; connect-src 'self'; img-src 'self'");
      return page(response,render({project,pins,saved,actor:saved&&sheets.actorForSheet(projectId,saved.family),history,source,base,latest,example:examplePlan(),sampleId,
        cut:saved&&sheets.linkedCut(projectId,saved),stems:saved&&sheets.soundtrack(projectId,saved),
        canBuild:sheetWorker?.canRender,canSample:!!sheetWorker,selection:saved&&selection(saved),next:randomUUID()}));
    }
  }
  if(request.method==='POST'){
    if(utility==='sample'||utility==='inspect'||action==='build'){
      if(!sheetWorker||!libraryFiles)throw new StudioError('Use the Studio host with the Library enabled.',409);
      if(utility==='sample'){
        const {movie}=await formData(request,64,[],['movie']);
        if(movie!==undefined&&movie!=='yes')throw new StudioError('Choose an example.');
        check();
        const pin=movie?await sheetWorker.movie(sheets,projectId,check):await sheetWorker.sample(sheets,projectId,check);
        check();
        return redirect(response,base+'?source='+pin);
      }
      if(utility==='inspect'){
        const {source}=await formData(request,100,['source']);
        check();
        const info=await sheetWorker.inspect(sheets,projectId,source,check);
        check();
        return json(info);
      }
      const {stamp,rights}=await formData(request,256,['stamp','rights']);
      check();
      if(rights!=='yes')throw new StudioError('Confirm you may use this source first.');
      await sheetWorker.build({sheets,projectId,id,stamp,check});
      check();
      return redirect(response,base+'/'+id+'#results');
    }
    if(!utility&&!id){
      const {data}=await formData(request,128*1024,['data']);
      check();
      const saved=sheets.save(projectId,parse(data));
      return request.headers.accept==='application/json'?json({id:saved.id}):redirect(response,base+'/'+saved.id+'#results');
    }
    if(action==='review'||action==='download'||action==='cut'){
      const fields=await formData(request,48*1024,action==='review'?['stamp','selection','data']:['stamp','selection'],
        action==='cut'?['audio']:[]);
      const current=()=>{
        check();
        const saved=sheets.ready(projectId,id,fields.stamp);
        if(selection(saved)!==fields.selection)throw new StudioError('This selection changed. Reopen the sheet before continuing.',409);
        return saved;
      };
      const saved=current();
      if(!libraryFiles)throw new StudioError('Open the connected Library first.',409);
      if(action==='download')return downloadSheet(response,libraryFiles,sheets,projectId,id,fields.stamp,current);
      const stems=fields.audio!==undefined?sheets.soundtrack(projectId,saved):[];
      for(const f of [saved.file,...saved.outputs,...stems])await libraryFiles.verify(f);
      current();
      if(action==='cut'){
        const cut=store.content.fromFrameSheet(projectId,id,fields.stamp,fields.selection,fields.audio);
        return redirect(response,'/studio/projects/'+projectId+'/content/cuts/'+cut);
      }
      sheets.review(projectId,id,fields.stamp,parse(fields.data));
      return redirect(response,base+'/'+id+'#results');
    }
  }
  throw new StudioError('Open a saved sheet to continue.',405);
}
