import {isLocalVoice,voiceProviders} from '../voice-runner.mjs';
import {canRehearse} from '../voice-auditions.mjs';
import {StudioError} from '../studio-fields.mjs';
import {firstPlay,readPlay} from './inside-rules.mjs';
import {revisionId} from './branch-rules.mjs';
import {cueKeys,cueNames} from './inside-voice.mjs';

function requireThat(ok,why='Open a table read from the original scene.',status=409){
  if(!ok)throw new StudioError(why,status);
}
export const optionKey=voice=>voice.provider+':'+voice.id;
export const voiceList=async runner=>(await runner?.voiceOptions?.()??[]).filter(isLocalVoice);

export function cast(list,pick){
  const voice=list.find(item=>optionKey(item)===pick?.id);
  requireThat(voice,'Choose one of the local voices installed on this host.');
  const {pace}=pick;
  const delivery=voice.provider==='kokoro'?{pace}:{pace,pitch:'middle',spacing:'light'};
  const {name,model,provider,id}=voice;
  return {voice:{name,model,provider,id},delivery};
}

export async function serveTable(tools,p,record,action){
  const {request,response,store,query,reply,formData,runner,pinRender,reviewMedia,libraryFiles,check,dispatch}=tools;
  const {table}=store.missions.auditions;
  requireThat(record?.cast?.length===2&&query.size===1);
  if(action==='read'){
    requireThat(request.method==='GET');
    return reply(response,table.review(p,record,query.get('reading')));
  }
  if(action==='table'){
    requireThat(request.method==='GET');
    const options=await voiceList(runner);
    const scope=store.missions.scope(p);
    check();
    return reply(response,{recent:table.recent(p,record),dispatch:!!dispatch,storage:!!(reviewMedia&&libraryFiles),
      scope:canRehearse(scope)?{id:scope.id,mode:scope.mode}:null,
      choices:options.map(v=>({id:optionKey(v),label:v.name+' · '+voiceProviders[v.provider]}))});
  }
  requireThat(request.method==='POST'&&reviewMedia&&libraryFiles,'Enable local speech and Library storage on this host.');
  const {data}=await formData(request,24576,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Choose the voices and lines again.');}
  requireThat(body&&typeof body==='object','Reopen the recording panel.',400);
  check();
  if(action==='cast'){
    requireThat(revisionId(body.requestId)&&revisionId(body.scopeId),'Reopen this recording panel and choose both voices.',400);
    let play;
    try{play=readPlay({...firstPlay(record.plan),slot:body.slot,talk:body.talk},record.plan,true);}
    catch(e){throw new StudioError(e.message);}
    const options=await voiceList(runner);
    const meeting={scene:record.id,take:record.take,slot:play.slot,talk:play.talk,
      partner:cast(options,body.partner),player:cast(options,body.player)};
    check();
    const id=table.draft(p,{requestId:body.requestId,scopeId:body.scopeId,meeting},
      (task,input)=>runner.validateTask(task,input));
    return reply(response,{id});
  }
  requireThat(action==='keep'&&pinRender&&cueKeys.includes(body.key));
  const {id,key,job,slot,who,line}=body;
  const selected=()=>{
    check();
    const read=table.review(p,record,id);
    const row=read.readings.find(item=>item.key===key);
    requireThat(slot===read.slot&&row?.job&&row.job===job&&who===row.who&&line===row.line,
      'The line or performer changed. Restore the original words or make a new table read.');
    requireThat(row.ms<=24000,'Shorten this line to 24 seconds or less and record again.');
    return row;
  };
  const row=selected();
  const take=store.content.voiceTake(p,job);
  const kept=await pinRender(p,job,take.audio,{title:take.title,label:cueNames[key]+' · '+row.pace,
    credit:row.voice,tool:voiceProviders[take.voice.provider]},undefined,pin=>{
      selected();
      return pin;
    });
  return reply(response,{version:kept.versionId,label:take.title+' · '+row.voice});
}
