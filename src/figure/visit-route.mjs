import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {actorGameContent} from './game-page.mjs';
import {visitDefaults} from './visit-rules.mjs';
import {releaseGame} from './game-release.mjs';
import {standalone} from './portable.mjs';

function invalid(){throw new StudioError('Choose the cast and a return action in this project.');}
function parseAdvice(value){
  if(value===undefined||value===null)return null;
  if(typeof value!=='string'||value.length>1400)invalid();
  let data;
  try{data=JSON.parse(value);}catch{invalid();}
  if(!data||typeof data!=='object')invalid();
  return data;
}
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
  if(kit==='meet-team'){
    if(query.size!==1||!version||request.method!=='POST')invalid();
    const {request:key,note,...fixed}=await formData(request,4096,['request','note'],
      Object.keys(visitDefaults).map(k=>'keep-'+k));
    const choices=Object.fromEntries(Object.entries(fixed).map(([key,v])=>[key.slice(5),v]));
    check();
    const work=book.assign(p,section,id,version,key,note,choices);
    return redirect(response,'/studio/projects/'+p+'/workspace/'+work);
  }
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
    const {advice,...data}=await formData(request,4096,['player','guest','approach','hello','refusal'],
      ['after','task','forget','gap','pace','advice']);
    check();
    const saved=book.save(p,section,id,data,parseAdvice(advice));
    return redirect(response,path+'/meet?version='+saved);
  }
  if(request.method!=='GET')throw new StudioError('Open a saved conversation.',405);
  const before=cursor(query,'before'),history=cursor(query,'history');
  const data={};
  if(query.has('crew')&&(!version||kit!=='meet')||query.has('advice')&&(version||kit!=='meet'))invalid();
  for(const key of query.keys()){
    if(query.getAll(key).length!==1)invalid();
    if(['version','before','history','crew','advice'].includes(key))continue;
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
  const source=saved&&(query.has('crew')||saved.credits.length)?
    {base:saved.id,work:query.get('crew'),keys:saved.credits.map(c=>c.token)}:parseAdvice(query.get('advice'));
  const team=source?book.advice(p,section,id,selection,source):null;
  const visitor={spec,path,selection,rows,older:roster.before,browsing:before!==null,team,request:randomUUID(),
    saved,versions,past:history!==null,canBuild:!!webBuilds,canFilm:project.media==='game'&&!!webBuilds&&!!tools.capabilities?.library};
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; connect-src 'self'");
  return page(response,renderGame({project,visitor,take}));
}
