import {StudioError} from '../studio-fields.mjs';
import {voiceProviders} from '../voice-runner.mjs';
import {canRehearse} from '../voice-auditions.mjs';
import {revisionId} from './branch-rules.mjs';
import {voiceList,optionKey,cast} from './inside-table-route.mjs';

function requireRead(ok,why='Reopen the table read in its saved scene.',status=409){
  if(!ok)throw new StudioError(why,status);
}

// Kept apart from the four fixed lines in a playable conversation. The
// recordings are local, private and never become an approved script.
export async function sceneRead(tools,p,record,action){
  const {request,store,query,formData,reply,response,check,runner,dispatch,libraryFiles,pinRender,reviewMedia}=tools;
  const {dialogue}=store.missions.auditions;
  requireRead(query.size===1);
  if(request.method==='GET'){
    if(action!=='list')return reply(response,dialogue.review(p,record,action,true));
    const options=await voiceList(runner);
    check();
    const scope=store.missions.scope(p);
    return reply(response,{dispatch:!!dispatch,storage:!!(reviewMedia&&libraryFiles&&pinRender),recent:dialogue.recent(p,record),
      scope:canRehearse(scope)?{id:scope.id,mode:scope.mode}:null,
      choices:options.map(v=>({id:optionKey(v),label:v.name+' · '+voiceProviders[v.provider]}))});
  }
  requireRead(request.method==='POST'&&['new','keep'].includes(action)&&reviewMedia&&libraryFiles&&pinRender,
    'Enable local voice rendering and Library storage to use the table read.');
  const {data}=await formData(request,65536,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Check the selected voices and lines.');}
  requireRead(body&&typeof body==='object'&&!Array.isArray(body));
  check();
  if(action==='new'){
    const {requestId,scopeId,parts,lines}=body;
    requireRead(Object.keys(body).length===4&&revisionId(requestId)&&revisionId(scopeId)&&Array.isArray(lines)&&
      lines.length>0&&lines.length<=8&&parts&&typeof parts==='object'&&!Array.isArray(parts),
      'Choose one to eight lines with local voices.',400);
    const roles=[...new Set(lines.map(line=>line?.role))];
    requireRead(roles.length===Object.keys(parts).length&&roles.every(role=>['a','b'].includes(role)&&Object.hasOwn(parts,role)));
    const options=await voiceList(runner);
    const speakers=Object.fromEntries(roles.map(role=>[role,cast(options,parts[role])]));
    check();
    const id=dialogue.draft(p,{requestId,scopeId,dialogue:{take:record.take,scene:record.id,lines,parts:speakers}},
      (task,input)=>runner.validateTask(task,input));
    return reply(response,{id});
  }
  const {id,key,job,line}=body;
  const current=()=>{
    check();
    const row=dialogue.review(p,record,id).readings.find(row=>row.key===key);
    requireRead(row?.job&&row.job===job&&line===row.line,'Reopen the exact recorded line for this performer.');
    requireRead(row.ms<=24000,'Choose a shorter reading for a scene of up to 24 seconds.');
    return row;
  };
  const row=current(),take=store.content.voiceTake(p,job);
  const kept=await pinRender(p,job,take.audio,{title:take.title,label:'Film stage · '+row.pace,
    credit:row.voice,tool:voiceProviders[take.voice.provider]},undefined,pin=>{current();return pin;});
  return reply(response,{key,version:kept.versionId,label:take.title+' · '+row.voice,
    speech:!!store.filmStage.articulation(p,kept.versionId)});
}
