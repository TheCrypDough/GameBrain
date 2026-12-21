import { produce } from './produce.mjs';
import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { encodeScene, loadScene, sources } from './scene.mjs';
import { fps, poseAt, worldPoint } from './plan.mjs';

const uid='[a-f0-9-]{36}';
export const scoutRoute=new RegExp(`^/studio/projects/(${uid})/scout(?:/(geometry|${uid})(?:/(edit|path[.]json|render|progress|inside[.]html))?)?$`);
const keys=['id','latest','from','key','stamp','plan','permissions'];
const busy=new WeakMap();

function download(take,source,verified) {
  const {scene,field}=verified;
  const positions=Array.from({length:take.report.frames},(_,frame)=>poseAt(take.plan,field,frame));
  const stops=take.plan.stops.map(({east,north,height,heading,pitch,fov,seconds})=>({
    east,north,height,heading,pitch,fov,seconds,...(scene.anchor&&worldPoint(scene.anchor,{east,north}))
  }));
  return {format:'GameBrain scout 1',fps,version:take.version,aspect:[16,9],
    axes:'Local metres east, north, up. Stop heights above ground. Headings clockwise from grid north, pitch up, horizontal FOV in degrees.',
    anchor:scene.anchor?{latitude:scene.anchor.latitude,longitude:scene.anchor.longitude,radius:scene.anchor.radius}:null,
    sources:source.pins?.map(pin=>pin.sha256)??[],credit:scene.credits,stops,positions,checks:take.report};
}
export async function serveScout([,p,id,op],tools) {
  const {request,response,store,formData,page,render,redirect,check,libraryFiles,query}=tools;
  const project=store.project(p),{library,scouts}=store;
  const base='/studio/projects/'+p+'/scout';
  const json=(data,name)=>{
    const bytes=Buffer.from(JSON.stringify(data));
    return response.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Length':bytes.length,
      ...(name&&{'Content-Disposition':'attachment; filename="'+name+'"'}),'Cache-Control':'no-store'}).end(bytes);
  };
  async function withScene(key,stamp,use) {
    check();
    const source=scouts.input(p,key,stamp);
    // Bound temporary space on the host. Do not cache another project's geometry.
    let active=busy.get(store);
    if(active&&(active.p!==p||active.stamp!==stamp||active.readers>=4))
      throw new StudioError('A location is already loading on this host. Try again in a moment.',409);
    if(!active) {
      active={p,stamp,readers:0,scene:loadScene(source,libraryFiles)};
      busy.set(store,active);
    }
    active.readers++;
    try {
      const verified=await active.scene;
      check();
      scouts.input(p,key,stamp);
      return await use(source,verified);
    } finally {
      if(--active.readers===0)busy.delete(store);
    }
  }
  if(id!=='geometry'&&['render','progress','inside.html'].includes(op))
    return produce({p,id,op,withScene,json,base},tools);
  if(request.method==='GET') {
    if(id==='geometry') {
      if(op)throw new StudioError('Choose a location.',404);
      return withScene(query.get('site'),query.get('stamp'),(_,verified)=>json(encodeScene(verified.scene)));
    }
    const take=id&&scouts.open(p,id);
    if(op==='path.json')
      return withScene(take.key,take.stamp,(source,verified)=>json(download(take,source,verified),'camera-v'+take.version+'.json'));
    const key=take?.key??query.get('site')??'bell-hill';
    const input=take?scouts.input(p,key,take.stamp):sources(library,p,key);
    const places=[{key:'bell-hill',title:'Bell Hill · practice town'}];
    if(libraryFiles) {
      for (const c of library.pinnedCities(p))places.push({key:'city-'+c.id,title:'City · '+c.title});
      for (const t of library.pinnedTerrains(p))places.push({key:'tile-'+t.id,title:'Terrain · '+t.title});
    }
    if (!places.some(o=>o.key===key))places.push({key,title:input.citySource?.city.title??input.tiles[0].terrain.title});
    const photos=scouts.choices(p,take);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; style-src-attr 'none'; img-src 'self'; media-src 'self'; connect-src 'self'");
    return page(response,render({base,project,take,key,places,photos,stamp:input.digest,versions:scouts.list(p),
      movie:take&&op!=='edit'&&!take.report.blocked?store.scoutFilms.open(p,id,take.digest):null,
      canFilm:!!(tools.filmPrinter?.ready&&libraryFiles),edit:!take||op==='edit',next:randomUUID()}));
  }
  if(request.method==='POST'&&!id){
    const fields=await formData(request,64*1024,keys);
    return withScene(fields.key,fields.stamp,(_,verified)=>{
      const saved=scouts.save(p,fields,verified);
      return redirect(response,base+'/'+saved.id);
    });
  }
  throw new StudioError('Choose a location action.',405);
}
