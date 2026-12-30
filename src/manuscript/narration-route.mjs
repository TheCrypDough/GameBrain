import {StudioError} from '../studio-fields.mjs';
import {canRehearse} from '../voice-auditions.mjs';
import {voiceProviders} from '../voice-runner.mjs';
import {revisionId} from '../figure/branch-rules.mjs';
import {cast,optionKey,voiceList} from '../figure/inside-table-route.mjs';
import {download} from './download.mjs';
import {maxParts} from './reading-lines.mjs';

function fields(row,keys){
  return row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===keys.length&&keys.every(k=>Object.hasOwn(row,k));
}
export async function readAloud(p,revision,view,tools){
  const {store,query,request,response,check,runner,dispatch,reviewMedia,page,render,reply,formData}=tools;
  const chapter=store.manuscript.open(p,revision),{narration}=store.missions.auditions;
  response.setHeader('Cache-Control','private, no-store');
  if(request.method==='GET'){
    if(query.size===1&&query.has('matches'))return reply(response,narration.matches(p,chapter,query.get('matches')));
    if(query.size===1&&query.has('reading'))return reply(response,narration.review(p,chapter,query.get('reading')));
    if(query.size)throw new StudioError('Choose a saved chapter for a private reading.');
    const options=await voiceList(runner);
    check();
    const scope=store.missions.scope(p);
    const aloud={
      scope:canRehearse(scope)?{id:scope.id,mode:scope.mode}:null,dispatch:!!dispatch,storage:!!reviewMedia,
      canJoin:!!reviewMedia&&!!runner.listeningCopy,
      choices:options.map(v=>({id:optionKey(v),name:v.name,provider:voiceProviders[v.provider]})),
      recent:narration.recent(p,chapter)
    };
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src 'self'");
    return page(response,render({...view,aloud,chapter}));
  }
  if(request.method==='POST'&&query.size===1&&query.get('assemble')==='1'&&reviewMedia)
    return download(p,chapter,null,tools);
  if(request.method==='POST'&&query.size===1&&query.has('download')&&reviewMedia)
    return download(p,chapter,query.get('download'),tools);
  if(request.method!=='POST'||query.size)throw new StudioError('Open a private reading first.',405);
  if(!reviewMedia)throw new StudioError('Enable local recording storage on the Studio host.',409);
  const {data}=await formData(request,16384,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Choose the parts to read.');}
  if(!fields(body,['requestId','scopeId','parts','lines'])||!revisionId(body.requestId)||!revisionId(body.scopeId)||
    !Array.isArray(body.parts)||!body.parts.length||body.parts.length>maxParts||
    body.parts.some(part=>!fields(part,['name','id','pace'])))throw new StudioError('Check the voices and lines.');
  const options=await voiceList(runner);
  const {requestId,scopeId,lines}=body;
  const parts=body.parts.map(part=>({name:part.name,...cast(options,part)}));
  check();
  const id=narration.draft(p,{requestId,scopeId,narration:{revision,lines,parts}},(task,input)=>runner.validateTask(task,input));
  return reply(response,{id});
}
