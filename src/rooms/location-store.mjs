import {surveyPreview,checkSurvey} from '../splats/building.mjs';
import {StudioError} from '../studio-fields.mjs';
import {connect,specification} from './flights.mjs';

export const connectedPlaceSchema=`
  CREATE TABLE IF NOT EXISTS connected_place(
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    series TEXT NOT NULL, version INTEGER NOT NULL,
    parent TEXT REFERENCES connected_place(id),
    record TEXT NOT NULL CHECK(json_valid(record)),
    created TEXT NOT NULL,
    UNIQUE(project_id,series,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS location_history ON connected_place(project_id);
  PRAGMA user_version=271;
`;

export function locationBook(db,write,project,places,captures){
  const {rooms}=places;
  function source(p,id){
    const {plan,space,revision}=rooms.forCrew(p,id);
    const saved=rooms.latest(p,space,id);
    return {id,space,revision,name:saved.plan.name,plan};
  }
  function options(p){
    project(p);
    return db.prepare(`SELECT l.id,l.space,l.revision,json_extract(l.record,'$.name') AS name,
      CASE WHEN l.space='design' THEN 'Design' ELSE json_extract(s.record,'$.name') END AS place
      FROM place_layout l LEFT JOIN studio_place s ON l.space=s.id AND l.project_id=s.project_id
      WHERE l.project_id=? AND (l.space='design' OR s.id IS NOT NULL)
      AND json_array_length(l.record,'$.floors')>0 ORDER BY l.rowid DESC LIMIT 200`).all(p);
  }
  function history(p){
    project(p);
    return db.prepare(`SELECT id,series,version,json_extract(record,'$.name') AS name,created,
      json_array_length(record,'$.levels') AS floors
      FROM connected_place WHERE project_id=? ORDER BY rowid DESC LIMIT 100`).all(p);
  }
  function row(p,id){
    const saved=db.prepare('SELECT * FROM connected_place WHERE project_id=? AND id=?').get(p,id);
    if(!saved)throw new StudioError('Open a saved location in this project.',404);
    return saved;
  }
  function assemble(p,record){
    try{
      const next=specification(JSON.parse(record));
      const plans=new Map([...new Set(next.levels)].map(id=>[id,rooms.shapes(p,id)]));
      return connect(next,plans);
    }catch(e){
      if(e instanceof StudioError)throw e;
      if(e instanceof SyntaxError||e instanceof TypeError)throw new StudioError('Check the connected floor plans.');
      throw new StudioError(e.message);
    }
  }
  function open(p,id){
    const {series,version,parent,created,record}=row(p,id);
    const saved=assemble(p,record).saved;
    const first=JSON.parse(series===id?record:row(p,series).record);
    const same=first.origin&&first.levels.length===saved.levels.length&&
      saved.levels.every((key,i)=>key===first.levels[i])&&
      saved.stairs.every((s,i)=>s.rise===first.stairs[i].rise&&s.from.every((n,j)=>n===s.to[j]));
    return {id,series,version,parent,created,saved,...(first.origin&&{origin:{...first.origin,same}})};
  }
  function saveSurvey(p,fields){
    const {id}=fields;
    if(typeof id!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))
      throw new StudioError('Reopen the scan preview.');
    return write(()=>{
      const {origin,spec,floors}=checkSurvey(captures,p,fields);
      const old=db.prepare('SELECT * FROM connected_place WHERE id=?').get(id);
      if(old){
        const first=JSON.parse(old.record);
        if(old.project_id!==p||old.parent||JSON.stringify(first.origin)!==JSON.stringify(origin)||
           JSON.stringify({...spec,levels:first.levels})!==JSON.stringify(specification(first)))
          throw new StudioError('This save already belongs to another edit.',409);
        return open(p,id);
      }
      // Keep each floor independently editable. Do not advance Design, a
      // previously imported floor or another place's current revision.
      const levels=floors.map(({plan})=>places.insertFloor(p,plan));
      const saved=assemble(p,JSON.stringify({...spec,levels})).saved;
      db.prepare('INSERT INTO connected_place VALUES(?,?,?,?,?,?,?)')
        .run(id,p,id,1,null,JSON.stringify({...saved,origin}),new Date().toISOString());
      return open(p,id);
    });
  }
  function save(p,{id,parent,record}){
    if(typeof id!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)||typeof parent!=='string')
      throw new StudioError('Reopen the location before saving.');
    return write(()=>{
      project(p);
      const before=parent?row(p,parent):null;
      const json=JSON.stringify(assemble(p,record).saved);
      const old=db.prepare('SELECT * FROM connected_place WHERE id=?').get(id);
      if(old){
        if(old.project_id!==p||old.parent!==(parent||null)||old.record!==json)
          throw new StudioError('This save already belongs to another edit.',409);
        return open(p,id);
      }
      if(before&&JSON.stringify(specification(JSON.parse(before.record)))===json)return open(p,parent);
      if(before&&db.prepare('SELECT 1 FROM connected_place WHERE project_id=? AND series=? AND version>?')
        .get(p,before.series,before.version))throw new StudioError('A newer version exists. Save a separate location or open the latest.',409);
      db.prepare('INSERT INTO connected_place VALUES(?,?,?,?,?,?,?)')
        .run(id,p,before?.series??id,(before?.version??0)+1,parent||null,json,new Date().toISOString());
      return open(p,id);
    });
  }
  return {source,options,history,open,save,saveSurvey,survey:(p,id,review)=>surveyPreview(captures,p,id,review),
    stage:(p,id)=>assemble(p,row(p,id).record)};
}
