import {StudioError} from '../studio-fields.mjs';
import {readShot,shotTime} from './shot.mjs';

export const actorFilmSchema=`
  CREATE TABLE IF NOT EXISTS figure_shot(
    id TEXT PRIMARY KEY,
    take TEXT NOT NULL REFERENCES figure_take(id),
    number INTEGER NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)),
    created_at TEXT NOT NULL,
    version_id TEXT UNIQUE REFERENCES library_version(id), report TEXT CHECK(json_valid(report)),
    cut_id TEXT REFERENCES content_cut(id),
    UNIQUE(take,number)
  ) STRICT;
  PRAGMA user_version=187;
`;
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);

export function actorShots(db,write,actors,library){
  function history(p,take,before=Number.MAX_SAFE_INTEGER){
    if(!Number.isSafeInteger(before)||before<1)throw new StudioError('Choose a saved shot.');
    return db.prepare(`SELECT f.id,f.number,f.settings->>'$.frame' AS frame,f.version_id IS NOT NULL AS printed
      FROM figure_shot f JOIN figure_take t ON t.id=f.take WHERE t.project_id=? AND f.take=? AND f.number<?
      ORDER BY f.number DESC LIMIT 16`).all(p,take,before);
  }
  function open(p,take,id){
    const actor=actors.open(p,take);
    const row=db.prepare(`SELECT number,settings FROM figure_shot WHERE take=? AND id=?`).get(take,id);
    if(!row)throw new StudioError('Choose a camera shot for this take.',404);
    const shot=readShot(JSON.parse(row.settings)),figure=actor.data;
    return {id,take,figure,shot,version:actor.version,number:row.number,...shotTime(figure,shot)};
  }
  function save(p,take,payload){
    if(!payload||!uuid(payload.id)||Object.keys(payload).length!==2)throw new StudioError('Save a camera shot with a new ID.');
    const {id}=payload;
    let settings;
    try{settings=JSON.stringify(readShot(payload.shot));}
    catch(error){throw new StudioError(error.message);}
    return write(()=>{
      actors.open(p,take);
      const prior=db.prepare('SELECT settings,take FROM figure_shot WHERE id=?').get(id);
      if(prior){
        if(prior.take!==take||prior.settings!==settings)throw new StudioError('This save was used for another shot.',409);
      }else{
        const number=db.prepare('SELECT coalesce(max(number),0)+1 AS n FROM figure_shot WHERE take=?').get(take).n;
        db.prepare('INSERT INTO figure_shot(id,take,number,settings,created_at) VALUES(?,?,?,?,?)')
          .run(id,take,number,settings,new Date().toISOString());
      }
      return open(p,take,id);
    });
  }
  function find(p,take,id){
    return db.prepare(`SELECT f.id AS shot,f.version_id AS id,v.asset_id AS asset,f.cut_id AS cut,
      v.sha256,v.size,b.version_id IS NOT NULL AS pinned FROM figure_shot f JOIN figure_take t ON t.id=f.take
      JOIN library_version v ON v.id=f.version_id
      LEFT JOIN project_library_version b ON b.project_id=t.project_id AND b.version_id=v.id
      WHERE t.project_id=? AND f.take=? AND f.id=?`).get(p,take,id)??null;
  }
  function keep(p,take,id,file,report){
    return write(()=>{
      const record=open(p,take,id);
      if(['id','width','height','fps','frames'].some(k=>report[k]!==record[k])||
        file.preview!=='video/mp4'||file.filename!=='performance.mp4'||file.kind!=='video'||
        file.size!==report.bytes||!Number.isSafeInteger(file.size)||file.size<1){
        throw new StudioError('Check the rendered file against the saved shot.',409);
      }
      if(find(p,take,id))throw new StudioError('This shot is already rendered.',409);
      const pin=library.saveActorMovie(p,record,file);
      db.prepare('UPDATE figure_shot SET version_id=?,report=? WHERE id=?')
        .run(pin.versionId,JSON.stringify(report),id);
      return pin;
    });
  }
  return {open,history,save,find,keep};
}
