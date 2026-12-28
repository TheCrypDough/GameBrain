import {StudioError} from '../studio-fields.mjs';
import {reelSettings,reelPlan} from './reel.mjs';

export const reelSchema=`
  CREATE TABLE IF NOT EXISTS system_reel(
    id TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES system_version(id),
    version INTEGER NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)),
    created_at TEXT NOT NULL, UNIQUE(source,version)
  ) STRICT;
  PRAGMA user_version=181;
`;
export function systemReels(db,write,systems){
  function read(source,id){
    const row=db.prepare('SELECT id,version,settings FROM system_reel WHERE source=? AND id=?').get(source.id,id);
    if(!row)throw new StudioError('Choose a film from this playtest.',404);
    const settings=JSON.parse(row.settings);
    return {id:row.id,version:row.version,settings,plan:reelPlan(source,settings)};
  }
  function open(p,version,id){
    return read(systems.open(p,version),id);
  }
  function list(source,before){
    if(!Number.isSafeInteger(before)||before<1)throw new StudioError('Choose a saved film.');
    const rows=db.prepare(`SELECT id,version,settings->>'$.title' AS title,settings->>'$.format' AS format
      FROM system_reel WHERE source=? AND version<? ORDER BY version DESC LIMIT 25`).all(source.id,before);
    return {rows:rows.slice(0,24),before:rows.length>24?rows[23].version:null};
  }
  function save(p,version,input){
    if(!input||typeof input!=='object'||Object.keys(input).length!==2||
      typeof input.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(input.id))
      throw new StudioError('Save a new version from this playtest.');
    return write(()=>{
      const source=systems.open(p,version);
      let data;
      try{data=JSON.stringify(reelSettings(source,input.settings));}catch(error){throw new StudioError(error.message);}
      const prior=db.prepare('SELECT source,settings FROM system_reel WHERE id=?').get(input.id);
      if(prior){
        if(prior.source!==version||prior.settings!==data)throw new StudioError('Reopen the saved film before making a second version.',409);
      }else{
        const next=db.prepare('SELECT coalesce(max(version),0)+1 AS n FROM system_reel WHERE source=?').get(version).n;
        db.prepare('INSERT INTO system_reel VALUES(?,?,?,?,?)').run(input.id,version,next,data,new Date().toISOString());
      }
      return read(source,input.id);
    });
  }
  return {open,list,save};
}
