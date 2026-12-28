import {StudioError} from '../studio-fields.mjs';

export const scenerySchema=`
  CREATE TABLE IF NOT EXISTS level_scenery(
    take TEXT PRIMARY KEY REFERENCES level_take(id),
    version TEXT UNIQUE NOT NULL REFERENCES library_version(id),
    placement TEXT NOT NULL CHECK(json_valid(placement))
  ) STRICT;
  PRAGMA user_version=197;
`;
export function levelScenery(db,write,saveVersion,pinVersion){
  function source(project,take){
    return db.prepare(`SELECT m.version,m.placement,v.id,v.size,v.sha256,v.asset_id,
      EXISTS(SELECT 1 FROM project_library_version WHERE project_id=t.project_id AND version_id=m.version) AS pinned
      FROM level_scenery m JOIN level_take t ON m.take=t.id JOIN library_version v ON v.id=m.version
      WHERE t.project_id=? AND m.take=?`).get(project,take);
  }
  function pinned(project){
    return db.prepare(`SELECT m.take,m.version,m.placement FROM level_scenery m
      JOIN level_take t ON m.take=t.id JOIN project_library_version p ON p.version_id=m.version
      WHERE t.project_id=? AND p.project_id=t.project_id`).all(project);
  }
  function keep(project,take,{placement},snapshot){
    return write(()=>{
      const draft=db.prepare('SELECT settings,version FROM level_take WHERE project_id=? AND id=?').get(project,take);
      if(!draft)throw new StudioError('Choose a level saved in this project.',404);
      if(snapshot.kind!=='model'||snapshot.filename!=='scenery.glb')throw new StudioError('Check the generated model.');
      if(source(project,take))throw new StudioError('Already made. Reopen the saved level to use its set.',409);
      const pin=saveVersion(null,{title:'Set · '+JSON.parse(draft.settings).title,label:'Level v'+draft.version,
        tool:'GameBrain · Level Studio',credit:'Studio creator',rights:'Created from private level geometry. Review before releasing.'},snapshot);
      pinVersion(project,pin.versionId);
      db.prepare('INSERT INTO level_scenery VALUES(?,?,?)').run(take,pin.versionId,JSON.stringify(placement));
      return pin;
    });
  }
  return {source,keep,pinned};
}
