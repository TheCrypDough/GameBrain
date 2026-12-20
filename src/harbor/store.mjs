import {StudioError} from '../studio-fields.mjs';
import {blueprint,commands,advance,replay} from './rules.mjs';

export const harborSchema=`
  CREATE TABLE IF NOT EXISTS harbor_world (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    parent TEXT REFERENCES harbor_world(id), version INTEGER NOT NULL, config TEXT NOT NULL,
    created TEXT NOT NULL, UNIQUE(project_id,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS harbor_round (
    id TEXT PRIMARY KEY, world_id TEXT NOT NULL REFERENCES harbor_world(id),
    events TEXT NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS harbor_rounds ON harbor_round(world_id,updated);
  CREATE TABLE IF NOT EXISTS harbor_build (
    world_id TEXT PRIMARY KEY REFERENCES harbor_world(id),
    revision_id TEXT UNIQUE NOT NULL REFERENCES revision(id)
  ) STRICT;
  PRAGMA user_version=119;
`;
const now=()=>new Date().toISOString();
const invalid=()=>{throw new StudioError('Check the voyage settings.')};
const stale=()=>{throw new StudioError('This voyage changed. Review the current state before trying again.',409)};
const missing=()=>{throw new StudioError('Open a voyage saved in this project.',404)};
const fromRow=r=>({id:r.id,version:r.version,created:r.created,config:JSON.parse(r.config),parent:r.parent});
const getId=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(value)?value:invalid();

export function harborWorlds(db,write,project,insertRevision){
  const check=p=>{
    if(project(p).media!=='game')throw new StudioError('Choose a game project to create a shared world.',409);
  };
  function open(p,id){
    const r=db.prepare('SELECT * FROM harbor_world WHERE project_id=? AND id=?').get(p,getId(id));
    if(!r)missing();
    return fromRow(r);
  }
  function history(p){
    check(p);
    return db.prepare('SELECT * FROM harbor_world WHERE project_id=? ORDER BY version DESC').all(p).map(fromRow);
  }
  function save(p,input){
    const key=getId(input?.id),parent=input.parent===null?null:getId(input.parent);
    let config;
    try{config=JSON.stringify(blueprint(input.config))}catch(err){throw new StudioError(err.message)}
    return write(()=>{
      check(p);
      const original=db.prepare('SELECT * FROM harbor_world WHERE id=?').get(key);
      if(original){
        if(p!==original.project_id||parent!==original.parent||config!==original.config)stale();
        return fromRow(original);
      }
      const latest=db.prepare('SELECT id,version FROM harbor_world WHERE project_id=? ORDER BY version DESC LIMIT 1').get(p);
      if((latest?.id??null)!==parent)stale();
      db.prepare('INSERT INTO harbor_world VALUES(?,?,?,?,?,?)').run(key,p,parent,(latest?.version??0)+1,config,now());
      return open(p,key);
    });
  }
  function rounds(p,id){
    open(p,id);
    return db.prepare(`SELECT id,created,updated,status,json_array_length(events) AS steps FROM harbor_round
      WHERE world_id=? ORDER BY updated DESC,rowid DESC`).all(id);
  }
  function round(p,id){
    const row=db.prepare(`SELECT r.* FROM harbor_round r JOIN harbor_world w ON w.id=r.world_id
      WHERE r.id=? AND w.project_id=?`).get(getId(id),p);
    if(!row)missing();
    const world=open(p,row.world_id),events=JSON.parse(row.events);
    return {id,world,events,state:replay(world.config,events),created:row.created,updated:row.updated};
  }
  function launch(p,id,key){
    return write(()=>{
      open(p,id);
      const exists=db.prepare('SELECT world_id FROM harbor_round WHERE id=?').get(getId(key));
      if(exists?.world_id===id)return round(p,key);
      if(exists)stale();
      const start=now();
      db.prepare("INSERT INTO harbor_round VALUES(?,?,'[]','sailing',?,?)").run(key,id,start,start);
      return round(p,key);
    });
  }
  function act(p,id,request){
    const {helm,action,expect}=request||{},key=getId(request?.id);
    if((helm!==0&&helm!==1)||!commands.includes(action)||!Number.isInteger(expect)||expect<0||expect>33)invalid();
    return write(()=>{
      const r=round(p,id);
      const duplicate=r.events.findIndex(e=>e.id===key);
      if(duplicate>=0){
        const old=r.events[duplicate];
        if(duplicate!==expect||old.helm!==helm||old.action!==action)stale();
        return r;
      }
      if(r.events.length!==expect)stale();
      const next=advance(r.state,helm,action);
      if(!next)stale();
      const timestamp=now();
      const events=[...r.events,{id:key,helm,action,at:timestamp}];
      db.prepare('UPDATE harbor_round SET events=?,status=?,updated=? WHERE id=?')
        .run(JSON.stringify(events),next.status,timestamp,id);
      return {...r,events,state:next,updated:timestamp};
    });
  }
  function built(p,id){
    open(p,id);
    return db.prepare('SELECT revision_id FROM harbor_build WHERE world_id=?').get(id)?.revision_id??null;
  }
  function build(p,id,packageData){
    return write(()=>{
      const world=open(p,id);
      if(built(p,id))throw new StudioError('The solo build is already available.',409);
      const notes='Single player · Light the two beacons, lift the star chart and return to port before the tide closes.';
      const label=`Harbor · v${world.version} · ${world.id.slice(0,8)}`;
      const key=insertRevision(p,{label,notes,destination:'browser'},null,null,packageData);
      db.prepare('INSERT INTO harbor_build VALUES (?,?)').run(id,key);
      return key;
    });
  }
  return {open,history,save,rounds,round,launch,act,built,build};
}
