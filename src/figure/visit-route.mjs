import {StudioError} from '../studio-fields.mjs';
import {dialogueGraph} from '../workspace/dialogue.mjs';
import {actorGameContent} from './game-page.mjs';
import {visitDefaults,gameRules,validRule} from './visit-rules.mjs';
import {standalone} from './portable.mjs';

function invalid(){throw new StudioError('Choose the cast and a return action in this project.');}

function prepare(store,p,output,query){
  const graph=dialogueGraph(output);
  const selection={player:'',guest:'',...visitDefaults};
  for(const key of query.keys()){
    if((!Object.hasOwn(selection,key)&&key!=='before')||query.getAll(key).length!==1)invalid();
    if(key!=='before')selection[key]=query.get(key);
  }
  for(const key of Object.keys(visitDefaults))if(!validRule(key,selection[key]))invalid();
  const picked=[];
  function cast(key,mark,name){
    const take=selection[key]?store.actors.open(p,selection[key]):store.filmStage.standIn(mark);
    if(selection[key])picked.push(take);
    return {...take.data,name};
  }
  const take={data:cast('player','a','Player')};
  const spec={figure:cast('guest','b','Partner'),graph,...gameRules(selection)};
  return {take,spec,selection,picked};
}

export async function visitorHtml(take,spec){
  const html=await standalone('movement',e=>actorGameContent({take,visitor:{spec},portable:true},e));
  return html.replace('<title>Movement range</title>','<title>Meet the character</title>');
}

export async function serveVisitor(project,section,id,kit,tools){
  const {request,response,store,query,page,renderGame,check}=tools;
  if(request.method!=='GET')throw new StudioError('Open a saved conversation.',405);
  const p=project.id;
  const output=store.workflowOutputs.open(p,section,id);
  const {take,spec,selection,picked}=prepare(store,p,output,query);
  check();
  response.setHeader('Cache-Control','private, no-store');
  if(kit==='meet.html'){
    if(query.has('before'))invalid();
    const content=Buffer.from(await visitorHtml(take,spec));
    check();
    response.setHeader('Content-Type','text/html; charset=utf-8');
    response.setHeader('Content-Disposition','attachment; filename="meet.html"');
    response.setHeader('Content-Length',content.length);
    return response.end(content);
  }
  const before=query.get('before');
  if(before!==null&&!/^[1-9]\d{0,15}$/.test(before))invalid();
  const roster=store.actors.page(p,before===null?null:Number(before));
  const rows=[...new Map([...picked,...roster.rows].map(row=>[row.id,row])).values()];
  const path='/studio/projects/'+p+'/workspace/'+section+'/output/'+id;
  const visitor={spec,path,selection,rows,older:roster.before,browsing:before!==null};
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; connect-src 'self'");
  return page(response,renderGame({project,visitor,take}));
}
