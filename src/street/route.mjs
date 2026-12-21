import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { packageStreet } from './pack.mjs';
import { street, example, ranges } from './plan.mjs';
import { streetManifest } from './manifest.mjs';
import { streetMovieRoute } from './movie-route.mjs';

const id='[a-f0-9-]{36}';
export const streetRoute=new RegExp(`^/studio/projects/(${id})/street(?:/(${id})(?:/(edit|build|render|progress|place|layout|kit|blender|kit[.]zip))?)?$`);
const fields=['id','parent','from','name','time','pack',...Object.keys(ranges)];

export async function serveStreet([,p,id,op],tools) {
  const {store,request,response,page,render,redirect,webBuilds,formData,check,streetExporter}=tools;
  const studio=store.streets,project=store.project(p),base='/studio/projects/'+p+'/street';
  const {method}=request;
  if(['render','place','progress'].includes(op))return streetMovieRoute(p,id,op,tools);
  if(op==='kit.zip'||op==='kit'||op==='blender') {
    if(!streetExporter)throw new StudioError('Enable the private Library to export a street kit.',409);
    if(op==='kit.zip'&&method==='GET')return streetExporter.download({store,p,id,response,check});
    if(op!=='kit.zip'&&method==='POST') {
      const {digest,confirm}=await formData(request,160,['confirm','digest']);
      check();
      if(confirm!=='yes')throw new StudioError('Confirm the files you want to save in Library.');
      await streetExporter.keep({store,p,id,digest,scene:op==='blender',check});
      return redirect(response,base+'/'+id+'#engine');
    }
    throw new StudioError('Choose a street export action.',405);
  }
  if(method==='GET'&&op==='layout') {
    const take=studio.open(p,id);
    const bytes=Buffer.from(JSON.stringify(streetManifest(take),null,2));
    return response.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Length':bytes.length,
      'Content-Disposition':'attachment; filename="street-v'+take.version+'.json"','Cache-Control':'no-store'}).end(bytes);
  }
  if(method==='GET'&&(!op||op==='edit')) {
    const items=studio.list(p), current=items[0]?.id??'';
    const take=id?studio.open(p,id):current?studio.open(p,current):null;
    const settings=take?.config??street(example);
    const edit=!take||op==='edit';
    response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy')+"; script-src 'self'; style-src-attr 'none'; media-src 'self'; connect-src 'self'");
    return page(response,render({ project,base,items,current,take,settings,edit,next:randomUUID(),canBuild:!!webBuilds,
      movie:!edit?store.streetMovies.open(p,take.id,take.digest).movie:null,
      canPrint:!!(tools.filmPrinter?.ready&&tools.libraryFiles),
      kit:!edit?store.library.street.open(p,take.id,take.digest):[],canExport:!!streetExporter,canBlend:!!streetExporter?.canBlend }));
  }
  if(method==='POST'&&!id) {
    const body=await formData(request,3000,fields);
    check();
    const take=studio.save(p,body);
    return redirect(response,base+'/'+take.id);
  }
  if(method==='POST'&&op==='build') {
    if(!webBuilds)throw new StudioError('Enable local web builds on this Studio host.',409);
    const {confirm,digest}=await formData(request,160,['confirm','digest']);
    check();
    if(confirm!=='yes')throw new StudioError('Review the street name and confirm the private browser build.');
    const take=studio.canBuild(p,id,digest);
    if(take.revision)await webBuilds.verify(store.revisionWebBuild(p,take.revision).build);
    const r=take.revision||await packageStreet(take.config,webBuilds,data=>{
      check();
      return studio.build(p,id,digest,data);
    });
    check();
    return redirect(response,'/studio/projects/'+p+'/revisions/'+r+'/play');
  }
  throw new StudioError('Choose a street action.',405);
}
