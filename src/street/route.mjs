import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { packageStreet } from './pack.mjs';
import { street, example, ranges, layout, shots, camera } from './plan.mjs';

const id='[a-f0-9-]{36}';
export const streetRoute=new RegExp(`^/studio/projects/(${id})/street(?:/(${id})(?:/(edit|build|layout))?)?$`);
const fields=['id','parent','from','name','time','pack',...Object.keys(ranges)];

export function streetManifest(take) {
  const set=layout(take.config);
  return { format:'GameBrain street set', version:1, layoutVersion:take.version,
    space:'Local metres. X east, Y up, Z south. d increases north. Scene z = 32 - d.',
    settings:take.config, lots:set.lots, fixtures:set.props, beacon:set.tower, stars:set.stars,
    road:set.spine.map((x,i)=>[x,set.heights[i],32-i*.5]),
    checks:take.checks, film:{ rate:24, shots, frames:Array.from({length:288},(_,f)=>camera(set,f)) } };
}

export async function serveStreet([,p,id,op],tools) {
  const {store,request,response,page,render,redirect,webBuilds,formData,check}=tools;
  const studio=store.streets,project=store.project(p),base='/studio/projects/'+p+'/street';
  const {method}=request;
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
    response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy')+"; script-src 'self'; style-src-attr 'none'");
    return page(response,render({ project,base,items,current,take,settings,edit,next:randomUUID(),canBuild:!!webBuilds }));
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
