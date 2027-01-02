import {createHash,randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {routeAnswers} from './route-review.mjs';
import {route,portableLocation,trail} from './location-route.mjs';

export const routeSchema=`
  CREATE TABLE IF NOT EXISTS location_walk(
    id TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES connected_place(id),
    version INTEGER NOT NULL, created TEXT NOT NULL,
    digest TEXT NOT NULL, controls TEXT NOT NULL CHECK(json_valid(controls)),
    UNIQUE(source,version), UNIQUE(source,digest)
  ) STRICT;
  PRAGMA user_version=272;
`;
const stamp=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const invalid=()=>new StudioError('Choose a saved route in this location.',404);
const changed=()=>new StudioError('The saved route no longer matches its original geometry and movement. Reopen the source plans.',409);

export function routeBook(db,write,places,rooms,insertRevision){
  function set(p,id){
    const stage=places.stage(p,id);
    const levelPlans=new Map([...new Set(stage.saved.levels)].map(key=>[key,rooms.shapes(p,key)]));
    const clean=portableLocation(stage,stage.saved.levels.map(key=>levelPlans.get(key)));
    return {stage,clean};
  }
  function reconstruct(p,id,text){
    const {stage,clean}=set(p,id);
    let take;
    try{take=route(stage,JSON.parse(text));}
    catch{throw new StudioError('Use a staircase and a walk up to 20 seconds from this location.');}
    const {frames,fields}=take;
    const digest=stamp([clean,fields,frames.map(v=>[v.east,v.north,v.height,v.pitch,v.heading].map(n=>Number(n.toFixed(6))))]);
    return {frames,fields,digest,clean,marks:trail(frames).length};
  }
  function open(p,id,key){
    const row=db.prepare(`SELECT w.version,w.created,w.controls,w.digest FROM location_walk w
      JOIN connected_place c ON c.id=w.source WHERE c.project_id=? AND w.source=? AND w.id=?`).get(p,id,key);
    if(!row)throw invalid();
    const result=reconstruct(p,id,row.controls);
    if(result.digest!==row.digest)throw changed();
    return {id:key,source:id,version:row.version,created:row.created,...result};
  }
  function save(p,id,text,picture=0){
    if(typeof text!=='string'||text.length>48000)throw new StudioError('Keep one route to 20 seconds.');
    const {digest,fields,frames}=reconstruct(p,id,text);
    if(!Number.isSafeInteger(picture)||picture<0||picture>frames.length)
      throw new StudioError('Choose a picture from this new take.');
    return write(()=>{
      const prior=db.prepare('SELECT id FROM location_walk WHERE source=? AND digest=?').get(id,digest);
      if(prior)return prior.id;
      const {version}=db.prepare('SELECT COALESCE(max(version),0)+1 AS version FROM location_walk WHERE source=?').get(id);
      const key=randomUUID();
      db.prepare('INSERT INTO location_walk VALUES(?,?,?,?,?,?)')
        .run(key,id,version,new Date().toISOString(),digest,JSON.stringify(fields));
      return key;
    });
  }
  function list(p,id){
    return db.prepare(`SELECT w.id,w.version,w.created,w.controls->>'$.flight' AS flight,w.controls->>'$.down' AS down,
        json_type(w.controls,'$.input')='array' AS manual
      FROM location_walk w JOIN connected_place c ON c.id=w.source WHERE c.project_id=? AND w.source=?
      ORDER BY w.version DESC LIMIT 60`).all(p,id);
  }
  function games(p,key,label=null){
    return db.prepare(`SELECT r.id,r.label,b.build->>'$.files[0].sha256' AS sha256
      FROM revision r JOIN revision_web_build b ON r.id=b.revision_id
      JOIN location_walk w ON w.id=b.build->>'$.locationGame.walk' AND w.digest=b.build->>'$.locationGame.digest'
      JOIN connected_place c ON c.id=w.source AND c.project_id=r.project_id
      WHERE r.project_id=? AND w.id=? AND b.build->>'$.provenance.source'='location-game' AND (? IS NULL OR r.label=?)
      ORDER BY r.rowid DESC LIMIT 8`).all(p,key,label,label);
  }
  function keepGame(p,key,label,build){
    // The file copy yields. Recheck under the same writer lock that commits the revision.
    return write(()=>{
      if(games(p,key,label).length)return null;
      return insertRevision(p,{label,destination:'browser',
        notes:'Retrace a camera route. Try the first turn with and without the demonstration. Check the last view on a second screen.'},
        null,null,build);
    });
  }
  function forTeam(p,key){
    const where=db.prepare('SELECT w.source FROM location_walk w JOIN connected_place c ON c.id=w.source WHERE c.project_id=? AND w.id=?').get(p,key);
    if(!where)throw invalid();
    return open(p,where.source,key);
  }
  return {open,save,list,games,keepGame,forTeam,replies:(p,take)=>routeAnswers(db,p,take),geometry:(p,id)=>set(p,id).clean};
}
