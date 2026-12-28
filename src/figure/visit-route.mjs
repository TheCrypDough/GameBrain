import {StudioError} from '../studio-fields.mjs';
import {actorGameContent} from './game-page.mjs';
import {visitDefaults} from './visit-rules.mjs';
import {releaseGame} from './game-release.mjs';
import {standalone} from './portable.mjs';

function invalid(){throw new StudioError('Choose the cast and a return action in this project.');}
function cursor(query,name){
  const value=query.get(name);
  if(value===null)return null;
  if(!/^[1-9]\d{0,15}$/.test(value)||!Number.isSafeInteger(Number(value)))invalid();
  return Number(value);
}

export async function visitorHtml(take,spec){
  const variant=!spec.graph.nodes.some(n=>n.memory)?'visit':spec.task==='none'?'promise':'errand';
  const html=await standalone('movement',e=>actorGameContent({take,visitor:{spec},portable:true},e),variant);
  return html.replace('<title>Movement range</title>','<title>Meet the character</title>');
}

export async function serveVisitor(project,section,id,kit,tools){
  const {request,response,store,query,page,renderGame,check,formData,redirect,webBuilds}=tools;
  const p=project.id,book=store.visits;
  const path='/studio/projects/'+p+'/workspace/'+section+'/output/'+id;
  const version=query.get('version');
  check();
  response.setHeader('Cache-Control','private, no-store');
  if(kit==='meet-build'){
    if(query.size!==1||!version)invalid();
    book.open(p,version,section,id);
    return releaseGame(p,version,'build',{...tools,
      async formData(req,size){return {data:JSON.stringify(await formData(req,size,['label']))};},
      reply:()=>redirect(response,path+'/meet?version='+version)
    },{book,game:({take,spec})=>visitorHtml(take,spec)});
  }
  if(kit==='meet'&&request.method==='POST'){
    if(query.size)invalid();
    const data=await formData(request,2048,['player','guest','approach','hello','refusal'],['after','task','forget','gap','pace']);
    check();
    const saved=book.save(p,section,id,data);
    return redirect(response,path+'/meet?version='+saved);
  }
  if(request.method!=='GET')throw new StudioError('Open a saved conversation.',405);
  const before=cursor(query,'before'),history=cursor(query,'history');
  const data={};
  for(const key of query.keys()){
    if(query.getAll(key).length!==1)invalid();
    if(['version','before','history'].includes(key))continue;
    if(version!==null||!['player','guest'].includes(key)&&!Object.hasOwn(visitDefaults,key))invalid();
    data[key]=query.get(key);
  }
  const saved=version!==null?book.open(p,version,section,id):null;
  const {take,spec,selection,picked}=saved??book.scene(p,section,id,data);
  if(kit==='meet.html'){
    if(before||history)invalid();
    const content=Buffer.from(await visitorHtml(take,spec));
    check();
    response.setHeader('Content-Type','text/html; charset=utf-8');
    response.setHeader('Content-Disposition','attachment; filename="meet.html"');
    response.setHeader('Content-Length',content.length);
    return response.end(content);
  }
  const roster=store.actors.page(p,before);
  const rows=[...new Map([...picked,...roster.rows].map(row=>[row.id,row])).values()];
  const versions=book.page(p,id,history);
  const visitor={spec,path,selection,rows,older:roster.before,browsing:before!==null,
    saved,versions,past:history!==null,canBuild:!!webBuilds,canFilm:project.media==='game'&&!!webBuilds&&!!tools.capabilities?.library};
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; connect-src 'self'");
  return page(response,renderGame({project,visitor,take}));
}
