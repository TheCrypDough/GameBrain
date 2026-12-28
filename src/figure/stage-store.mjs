import {maxStageModel} from './stage-glb.mjs';
import {sameGrade,stageProfile} from './stage-style.mjs';
import {lineupWriter} from '../workspace/lineup-transaction.mjs';
import {StudioError} from '../studio-fields.mjs';
import {readStage,stageTime,sceneModels} from './stage.mjs';
import {timing} from './recipe.mjs';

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
export function filmStage(db,write,actors,library,looks,images){
  const eligible=`FROM project_library_version b JOIN library_version v ON v.id=b.version_id
    JOIN library_asset a ON a.id=v.asset_id WHERE b.project_id=? AND a.kind='model'
    AND lower(v.filename) LIKE '%.glb' AND v.size BETWEEN 1 AND ?`;
  function models(p){
    return db.prepare(`SELECT v.id,a.title,v.label ${eligible} ORDER BY a.title,v.label,v.id`).all(p,maxStageModel);
  }
  function model(p,id){
    const item=uuid(id)&&db.prepare(`SELECT v.id,v.size,v.sha256 ${eligible} AND v.id=?`).get(p,maxStageModel,id);
    requireValue(item,'Pin the original GLB to this project or choose another model.',409);
    return item;
  }
  function plate(p,id){
    const row=images(p).find(r=>r.id===id);
    requireValue(row,'Pin the same PNG or JPEG to this project again, or choose another background.',409);
    return row;
  }
  function history(p,take,before=Number.MAX_SAFE_INTEGER){
    requireValue(Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT s.id,s.number,s.partner IS NOT NULL AS pair,
      json_array_length(s.settings,'$.shots') AS shots,s.version_id IS NOT NULL AS printed
      FROM performance_scene s JOIN figure_take t ON s.take=t.id
      WHERE s.take=? AND t.project_id=? AND s.number<? ORDER BY s.number DESC LIMIT 13`).all(take,p,before);
    return {rows:rows.slice(0,12),before:rows.length>12?rows[11].number:null};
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
  function save(p,take,body,token){
    requireValue(body&&Object.keys(body).length===3&&uuid(body.id)&&(body.partner===null||uuid(body.partner)));
    const {id,partner}=body;
    requireValue(take!==partner,'Choose another take for B.');
    let plan;
    try{plan=readStage(body.plan,!!partner);}
    catch(error){throw new StudioError(error.message);}
    if(plan.style){
      const record=plan.style.source==='project'?looks.open(p,plan.style.look):null;
      requireValue(sameGrade(plan.style,stageProfile(plan.style.source,record)),
        'The colors differ from the chosen look. Reopen that version.',409);
    }
    const settings=JSON.stringify(plan);
    return lineupWriter(db,write,token)(()=>{
      if(plan.plate)plate(p,plan.plate.version);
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
      for(const [,item] of sceneModels(record.plan))model(p,item.version);
      const pin=library.saveStageMovie(p,record,file);
      db.prepare('UPDATE performance_scene SET version_id=?,report=? WHERE id=?').run(pin.versionId,JSON.stringify(report),id);
      return pin;
    });
  }
  return {open,history,performer,models,model,save,find,keep};
}
