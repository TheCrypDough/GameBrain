import {stageStory} from './stage-story.mjs';
import {readPlay} from './inside-rules.mjs';
import {rehearsals} from './inside-rehearsal.mjs';
import {boardSetup,boardStages,retainBoard,stagedBoard,matchStage} from './stage-board.mjs';
import {siteFor} from './stage-site.mjs';
import {recordings} from './stage-cues.mjs';
import {maxStageModel} from './stage-glb.mjs';
import {sameGrade,stageProfile} from './stage-style.mjs';
import {randomUUID} from 'node:crypto';
import {inLineup,lineupWriter} from '../workspace/lineup-transaction.mjs';
import {StudioError} from '../studio-fields.mjs';
import {readStage,stageTime,sceneModels} from './stage.mjs';
import {timing,readFigure,defaultFigure} from './recipe.mjs';

export const stageSchema=`
  CREATE TABLE IF NOT EXISTS performance_scene(
    id TEXT PRIMARY KEY,
    take TEXT NOT NULL REFERENCES figure_take(id),
    partner TEXT REFERENCES figure_take(id),
    number INTEGER NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)),
    created_at TEXT NOT NULL,
    version_id TEXT UNIQUE REFERENCES library_version(id),
    report TEXT CHECK(json_valid(report)), cut_id TEXT REFERENCES content_cut(id),
    UNIQUE(take,number)
  ) STRICT;
  PRAGMA user_version=192;
`;

const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v);
function requireValue(ok,message='Check the scene and its performers.',status=400){
  if(!ok)throw new StudioError(message,status);
}
export function filmStage(db,write,actors,library,looks,images,voiceArticulation,storyLab){
  const eligible=`FROM project_library_version b JOIN library_version v ON v.id=b.version_id
    JOIN library_asset a ON a.id=v.asset_id WHERE b.project_id=? AND a.kind='model'
    AND lower(v.filename) LIKE '%.glb' AND v.size BETWEEN 1 AND ?`;
  const gameModel="v.filename='gesture-player.glb' AND v.tool='GameBrain · Gesture transfer'";
  function models(p){
    return db.prepare(`SELECT v.id,a.title,v.label,(${gameModel}) AS playable ${eligible} ORDER BY a.title,v.label,v.id`).all(p,maxStageModel);
  }
  function hasControls(p,id){
    return !!(uuid(id)&&db.prepare(`SELECT 1 ${eligible} AND v.id=? AND ${gameModel}`).get(p,maxStageModel,id));
  }
  function model(p,id){
    const item=uuid(id)&&db.prepare(`SELECT v.id,v.size,v.sha256 ${eligible} AND v.id=?`).get(p,maxStageModel,id);
    requireValue(item,'Pin the original GLB to this project or choose another model.',409);
    return item;
  }
  const spoken=`FROM project_library_version b JOIN library_version v ON v.id=b.version_id
    JOIN library_asset a ON a.id=v.asset_id WHERE b.project_id=? AND a.kind='audio'
    AND (lower(v.filename) LIKE '%.mp3' OR lower(v.filename) LIKE '%.wav') AND v.size BETWEEN 1 AND 16777216`;
  function voices(p){
    return db.prepare(`SELECT v.id,a.title,v.label ${spoken} ORDER BY a.title,v.label,v.id`).all(p);
  }
  function voice(p,id){
    const item=uuid(id)&&db.prepare(`SELECT v.id AS version_id,v.size,v.sha256,v.filename ${spoken} AND v.id=?`).get(p,id);
    requireValue(item,'Pin the original MP3 or WAV in this project or replace the line.',409);
    return item;
  }
  const articulation=(p,id)=>voiceArticulation?.(p,voice(p,id));
  function verifyRecording(p,v){
    const take=voice(p,v.version);
    if(v.speech)requireValue(voiceArticulation?.(p,take),'Pin the original voice with its speech timing.',409);
  }
  function plate(p,id){
    const row=images(p).find(r=>r.id===id);
    requireValue(row,'Pin the same PNG or JPEG to this project again, or choose another background.',409);
    return row;
  }
  function history(p,take,before=Number.MAX_SAFE_INTEGER,spokenOnly=false,outdoorOnly=false,pairsOnly=false){
    requireValue(Number.isSafeInteger(before)&&before>0);
    const order=take?'s.number':'s.rowid';
    const rows=db.prepare(`SELECT s.id,s.take,s.number,s.partner IS NOT NULL AS pair,
      t.name AS lead, json_extract(s.settings,'$.title') AS title, ${order} AS cursor,
      json_array_length(s.settings,'$.shots') AS shots,s.version_id IS NOT NULL AS printed
      FROM performance_scene s JOIN figure_take t ON s.take=t.id
      WHERE t.project_id=? AND (?=0 OR json_type(s.settings,'$.sound')='object')
        AND (?=0 OR s.partner IS NOT NULL) AND (?=0 OR json_type(s.settings,'$.site')='object') ${take?'AND s.take=?':''} AND ${order}<? ORDER BY ${order} DESC LIMIT 13`)
      .all(p,Number(spokenOnly),Number(pairsOnly),Number(outdoorOnly),...(take?[take]:[]),before);
    return {rows:rows.slice(0,12),before:rows.length>12?rows[11].cursor:null};
  }
  function standIn(mark,choices=undefined){
    const cast=mark==='a'?{name:'Studio lead',motion:'greet'}:
      {name:'Studio partner',motion:'guard',body:'compact',suit:'orbit',fabric:'#15717a',trim:'#ffd79e'};
    if(choices!==undefined)requireValue(choices&&!Array.isArray(choices)&&typeof choices==='object'&&
      Object.keys(choices).length===4&&['body','motion','suit','face'].every(k=>Object.hasOwn(choices,k)));
    let data;
    try{data=readFigure({...defaultFigure,...cast,...choices,light:'amber'});}
    catch{throw new StudioError('Choose an available build, motion, outfit and expression.');}
    return {id:mark==='a'?null:'stand-in',version:0,data};
  }
  function firstScene(p,take,body,outer){
    const preview=body&&Object.hasOwn(body,'preview');
    requireValue(body&&typeof body==='object'&&Object.keys(body).length===3+Number(preview)+Number(Object.hasOwn(body,'board'))&&Object.hasOwn(body,'partner')&&
      Object.hasOwn(body,'plan')&&uuid(body.id)&&(body.partner===null||body.partner==='stand-in'||uuid(body.partner)));
    if(preview){
      const slots=body.preview;
      requireValue(slots&&typeof slots==='object'&&!Array.isArray(slots)&&Object.keys(slots).length>0&&
        Object.keys(slots).every(mark=>mark==='a'?!take:mark==='b'&&body.partner==='stand-in'));
    }
    // The first save creates only the stock takes that this scene needs.
    // Roll them back with it and reuse the untouched takes on the next save.
    return inLineup(db,lineupWriter(db,write,outer),token=>{
      const getMark=(mark,other)=>{
        const {data}=standIn(mark,body.preview?.[mark]);
        const found=db.prepare(`SELECT id FROM figure_take WHERE project_id=? AND name=? AND settings=?
          AND previous IS NULL AND workflow IS NULL AND design IS NULL AND id<>?
          ORDER BY rowid LIMIT 1`).get(p,data.name,JSON.stringify(data),other??'');
        if(found)return found.id;
        return actors.save(p,{id:randomUUID(),previous:null,design:null,workflow:null,data},token).id;
      };
      const lead=take??getMark('a',body.partner);
      const partner=body.partner==='stand-in'?getMark('b',lead):body.partner;
      const id=save(p,lead,{id:body.id,partner,plan:body.plan,...(Object.hasOwn(body,'board')&&{board:body.board})},token);
      return {take:lead,id};
    });
  }
  const drafts=rehearsals(db,write);
  // A first save can include stock actors, an optional production link and
  // a playable choice. Keep them in the same transaction, including retries.
  function saveDirection(p,take,body,outer){
    const film=(data,token)=>!take||data?.partner==='stand-in'?
      firstScene(p,take,data,token):{id:save(p,take,data,token)};
    if(!body||!Object.hasOwn(body,'choice'))return film(body,outer);
    const {choice,...scene}=body;
    const linked=!!choice&&Object.hasOwn(choice,'decision');
    requireValue(choice&&Object.keys(choice).length===2+Number(linked)&&uuid(choice.id)&&choice.settings&&!Object.hasOwn(choice.settings,'talk'),
      'Check both actions before saving this rehearsal.');
    return inLineup(db,lineupWriter(db,write,outer),token=>{
      const decision=linked?stageStory(storyLab,p,choice.decision).key:undefined;
      const saved=film(scene,token);
      const record=open(p,saved.take??take,saved.id);
      let settings;
      try{settings=readPlay(choice.settings,record.plan,record.cast.length===2);}
      catch(error){throw new StudioError(error.message);}
      const draft=drafts.keep(p,record.id,choice.id,null,
        ()=>({settings,note:'',department:'film',incomplete:false,decision}),token);
      return {...saved,rehearsal:draft.id};
    });
  }
  function performer(p,id){
    const row=actors.open(p,id);
    return {id:row.id,version:row.version,data:row.data};
  }
  function open(p,take,id){
    const row=db.prepare('SELECT number,settings,partner FROM performance_scene WHERE id=? AND take=?').get(id,take);
    requireValue(row,'Open a saved scene with the original lead.',404);
    const cast=[performer(p,take)];
    if(row.partner)cast.push(performer(p,row.partner));
    const plan=readStage(JSON.parse(row.settings),!!row.partner);
    return {id,take,number:row.number,cast,plan,...stageTime(plan)};
  }
  function setupFor(p,take,id){
    const record=open(p,take,id);
    const {plan}=record;
    if(plan.plate)plate(p,plan.plate.version);
    for(const [,item] of sceneModels(plan))model(p,item.version);
    return record;
  }
  function matched(p,source,key){
    const [take,id,...extra]=key.split('.');
    requireValue(uuid(take)&&uuid(id)&&!extra.length,'Choose a scene to match.');
    const record=setupFor(p,take,id),plan=matchStage(record,source);
    const [lead,standby]=record.cast;
    return {lead,standby:standby??null,plan,
      match:{id,take,number:record.number,lead:lead.data.name,title:record.plan.title}};
  }
  function save(p,take,body,token){
    requireValue(body&&Object.keys(body).length===3+Number(Object.hasOwn(body,'board'))&&uuid(body.id)&&(body.partner===null||uuid(body.partner)));
    const {id,partner}=body;
    requireValue(take!==partner,'Choose another take for B.');
    let plan;
    try{plan=readStage(body.plan,!!partner);}
    catch(error){throw new StudioError(error.message);}
    for(const style of [plan.style,...plan.shots.map(shot=>shot.look)]){
      if(!style)continue;
      const record=style.source==='project'?looks.open(p,style.look):null;
      requireValue(sameGrade(style,stageProfile(style.source,record)),
        'The colors differ from the chosen look. Reopen that version.',409);
    }
    const settings=JSON.stringify(plan);
    return lineupWriter(db,write,token)(()=>{
      if(plan.site){
        const {id,point,bearing}=plan.site;
        const row=db.prepare('SELECT settings FROM landscape_take WHERE project_id=? AND id=?').get(p,id);
        requireValue(row,'Open a landscape version from this project.',404);
        const source=siteFor({id,data:JSON.parse(row.settings)});
        requireValue(JSON.stringify({...source,point,bearing})===JSON.stringify(plan.site),
          'The set differs from its saved landscape. Reopen that version.',409);
      }
      if(plan.plate)plate(p,plan.plate.version);
      for(const v of recordings(plan.sound,plan.cues))verifyRecording(p,v);
      for(const [,item] of sceneModels(plan))model(p,item.version);
      for(const [key,who] of [['a',take],['b',partner]]){
        if(!who)continue;
        const {data}=performer(p,who);
        requireValue(plan[key].finish!=='enter'||timing(data).stride>0,'Choose a walk or run take for a moving entrance.');
      }
      const prior=db.prepare('SELECT take,partner,settings FROM performance_scene WHERE id=?').get(id);
      if(prior){
        requireValue(prior.take===take&&prior.partner===partner&&prior.settings===settings,
          'That save was used for another scene. Reopen it or make a new save.',409);
      }else{
        const {number}=db.prepare('SELECT coalesce(max(number),0)+1 AS number FROM performance_scene WHERE take=?').get(take);
        db.prepare('INSERT INTO performance_scene(id,take,partner,number,settings,created_at) VALUES(?,?,?,?,?,?)')
          .run(id,take,partner,number,settings,new Date().toISOString());
      }
      retainBoard(db,p,id,body.board,prior);
      return id;
    });
  }
  function find(p,take,id){
    return db.prepare(`SELECT s.id AS scene,v.id,v.asset_id AS asset,s.cut_id AS cut,
      v.sha256,v.size,b.version_id IS NOT NULL AS pinned FROM performance_scene s
      JOIN figure_take t ON t.id=s.take JOIN library_version v ON v.id=s.version_id
      LEFT JOIN project_library_version b ON b.project_id=t.project_id AND b.version_id=v.id
      WHERE t.project_id=? AND t.id=? AND s.id=?`).get(p,take,id)??null;
  }
  function keep(p,take,id,file,report){
    return write(()=>{
      const record=open(p,take,id);
      requireValue(['id','width','height','fps','frames'].every(k=>report[k]===record[k])&&
        file.preview==='video/mp4'&&file.filename==='scene.mp4'&&file.kind==='video'&&file.size===report.bytes&&
        Number.isSafeInteger(file.size)&&file.size>0,'Check the rendered scene against the saved cameras.',409);
      requireValue(!find(p,take,id),'This scene has already been rendered.',409);
      if(record.plan.plate)plate(p,record.plan.plate.version);
      for(const v of recordings(record.plan.sound,record.plan.cues))verifyRecording(p,v);
      for(const [,item] of sceneModels(record.plan))model(p,item.version);
      const pin=library.saveStageMovie(p,record,file);
      db.prepare('UPDATE performance_scene SET version_id=?,report=? WHERE id=?').run(pin.versionId,JSON.stringify(report),id);
      return pin;
    });
  }
  function built(p,request){
    return db.prepare(`SELECT r.id FROM revision_web_build b JOIN revision r ON b.revision_id=r.id
      WHERE r.project_id=? AND b.build->>'$.inside.request'=?`).get(p,request)?.id;
  }
  function interactive(p,take,scene){
    return db.prepare(`SELECT r.id,r.label FROM revision_web_build b JOIN revision r ON b.revision_id=r.id
      WHERE r.project_id=? AND b.build->>'$.inside.scene'=? AND b.build->>'$.inside.take'=?
      ORDER BY r.rowid DESC LIMIT 12`).all(p,scene,take);
  }
  function filmRequest(p,request){
    return db.prepare(`SELECT r.id FROM revision_web_build b JOIN revision r ON b.revision_id=r.id
      WHERE r.project_id=? AND b.build->>'$.branchFilm.request'=?`).get(p,request)?.id;
  }
  function films(p,pin=[]){
    const history=db.prepare(`SELECT r.id,r.label FROM revision_web_build b JOIN revision r ON b.revision_id=r.id
      WHERE r.project_id=? AND b.build->>'$.provenance.source'='branching-film'
      ORDER BY r.rowid DESC LIMIT 12`).all(p);
    const sources=db.prepare(`SELECT r.id,r.label,s.id scene,s.take,s.settings plan,
        b.build->'$.inside.settings' settings,json_type(b.build,'$.inside.lines')='object' hasLines,
        json_type(b.build,'$.inside.decision')='text' hasStory
      FROM revision r JOIN revision_web_build b ON b.revision_id=r.id
      JOIN performance_scene s ON s.id=b.build->>'$.inside.scene' AND s.take=b.build->>'$.inside.take'
      JOIN figure_take t ON t.id=s.take AND t.project_id=r.project_id
      WHERE r.project_id=? AND b.build->>'$.provenance.source'='interactive-scene'
      ORDER BY r.id IN(SELECT value FROM json_each(?)) DESC,r.rowid DESC LIMIT 72`).all(p,JSON.stringify(pin));
    return {history,sources};
  }
  return {rehearsals:drafts,saveDirection,articulation,setupFor,matched,fromBoard:(p,key)=>boardSetup(db,p,key),boardFor:(p,id)=>stagedBoard(db,p,id),
    stagesFor:(p,id)=>boardStages(db,p,id),films,filmRequest,built,interactive,open,history,performer,models,model,hasControls,voices,voice,standIn,firstScene,save,find,keep};
}
