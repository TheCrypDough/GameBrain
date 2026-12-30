import {StudioError} from '../studio-fields.mjs';
import {voiceProviders} from '../voice-runner.mjs';
import {canRehearse} from '../voice-auditions.mjs';
import {revisionId} from '../figure/branch-rules.mjs';
import {voiceList,optionKey,cast} from '../figure/inside-table-route.mjs';
import {loadVoice} from '../figure/stage-audio.mjs';
import {voiceWave,hz,maxTime} from '../sound-edit/mix.mjs';
import {rolesFor} from './ensemble.mjs';

function expect(ok,message='Reopen these recordings from the same saved quest.',status=409){
  if(!ok)throw new StudioError(message,status);
}
const fields=(row,names)=>!!row&&typeof row==='object'&&!Array.isArray(row)&&
  names.length===Object.keys(row).length&&names.every(k=>Object.hasOwn(row,k));

export async function serveEnsemble(tools,p,record,action){
  const {request,response,store,formData,reply,check,runner,dispatch,libraryFiles,pinRender,reviewMedia}=tools;
  expect(record.genre==='quest');
  const {ensemble}=store.missions.auditions;
  response.setHeader('Cache-Control','private, no-store');
  if(request.method==='GET'){
    if(action!=='voices')return reply(response,ensemble.review(p,record,action));
    const choices=await voiceList(runner);
    check();
    const scope=store.missions.scope(p);
    return reply(response,{recent:ensemble.recent(p,record),dispatch:!!dispatch,
      storage:!!(reviewMedia&&libraryFiles&&pinRender),scope:canRehearse(scope)?{id:scope.id,mode:scope.mode}:null,
      choices:choices.map(v=>({id:optionKey(v),label:v.name+' · '+voiceProviders[v.provider]}))});
  }
  expect(request.method==='POST'&&['start','keep','trim'].includes(action)&&reviewMedia&&libraryFiles&&pinRender,
    'Enable local speech and Library storage on this host.');
  const {data}=await formData(request,16384,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Choose the cast and replies again.');}
  check();
  if(action==='start'){
    expect(fields(body,['requestId','scopeId','keys','parts'])&&revisionId(body.requestId)&&revisionId(body.scopeId),
      'Select your cast and the lines to record.',400);
    const {requestId,scopeId,keys,parts}=body;
    const roles=rolesFor(keys);
    expect(fields(parts,roles)&&roles.every(role=>fields(parts[role],['id','pace'])));
    const list=await voiceList(runner);
    const selected=Object.fromEntries(roles.map(role=>[role,cast(list,parts[role])]));
    check();
    const id=ensemble.draft(p,{requestId,scopeId,ensemble:{level:record.id,keys,parts:selected}},
      (task,input)=>runner.validateTask(task,input));
    return reply(response,{id});
  }

  const trim=action==='trim';
  expect(fields(body,['id','picks'])&&revisionId(body.id)&&Array.isArray(body.picks)&&
    body.picks.length>0&&body.picks.length<=(trim?1:9)&&body.picks.every(row=>fields(row,['key','job'])&&typeof row.job==='string'&&!!row.job));
  rolesFor(body.picks.map(p=>p.key));
  const selected=()=>{
    check();
    const {readings}=ensemble.review(p,record,body.id);
    return body.picks.map(({key,job})=>{
      const row=readings.find(r=>r.key===key);
      expect(row&&row.job===job,'Check the recordings against the selected performances.');
      return row;
    });
  };
  const rows=selected();
  const limit='Choose fewer replies or trim one first. A game holds up to 30 seconds of distinct sounds.';
  if(!trim)expect(rows.reduce((n,row)=>n+row.ms,0)<=maxTime*1000+rows.length,limit);
  const files=[],items=[];
  let samples=0;
  for(const {job,voice,pace,key,line} of rows){
    check();
    const take=store.content.voiceTake(p,job);
    const kept=await pinRender(p,job,take.audio,{title:take.title,label:'Quest cast · '+pace,
      credit:voice,tool:voiceProviders[take.voice.provider]},undefined,pin=>{check();return pin;});
    check();
    const original=store.filmStage.voice(p,kept.versionId);
    store.content.verifyVoiceLine(p,original,line);
    expect(original.sha256===take.audio.sha256);
    if(trim)return reply(response,{key,version:kept.versionId});
    const bytes=await loadVoice(store.filmStage,p,libraryFiles,kept.versionId);
    const end=bytes.length/2;
    samples+=end;
    expect(end>=hz/10&&samples<=maxTime*hz,limit);
    const pcm=new Int16Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
    files.push({filename:'sound-edit.wav',bytes:Buffer.from(voiceWave(pcm))});
    items.push({title:take.title,take:original,start:0,end});
  }
  // A failed decode leaves at most the requested originals in the Library.
  // The stereo selections commit together. The saved game never changes here.
  const pins=await libraryFiles.retainGeneratedSet(files,snapshots=>{
    selected();
    return store.library.voiceExcerpts.saveSet(p,items,snapshots);
  });
  for(const pin of pins)await libraryFiles.verify(store.library.version(pin.assetId,pin.versionId));
  check();
  return reply(response,{lines:pins.map(({versionId},i)=>({key:rows[i].key,version:versionId}))});
}
