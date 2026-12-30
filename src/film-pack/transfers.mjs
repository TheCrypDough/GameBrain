import {StudioError} from '../studio-fields.mjs';

export const sceneGameSchema=`
  CREATE TABLE IF NOT EXISTS film_scene_binding(
    revision TEXT NOT NULL REFERENCES revision(id),
    original TEXT NOT NULL REFERENCES revision(id),
    scene_set TEXT NOT NULL REFERENCES film_scene_set(id),
    slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 11),
    event TEXT NOT NULL, version TEXT NOT NULL REFERENCES library_version(id),
    render TEXT, PRIMARY KEY(revision,event)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS film_scene_set_copy ON film_scene_binding(scene_set,revision);
  CREATE INDEX IF NOT EXISTS film_scene_set_render ON film_scene_binding(render,version);
  PRAGMA user_version=257;
`;

// A marker, sound or other action may change in a later revision. Only
// keep the link where the same event still plays the exact footage and track.
export function inheritSceneLinks(db,p,id,parent,build){
  if(!build?.cinematic)return;
  const rows=db.prepare(`SELECT b.*, json_extract(c.value,'$.scene.captions.sha256') AS track
    FROM film_scene_binding b JOIN revision r ON r.id=b.revision
    JOIN revision_web_build w ON w.revision_id=b.revision
    JOIN json_each(w.build,'$.cinematic.cues') c ON c.value->>'$.event'=b.event
    WHERE r.project_id=? AND r.id=? AND c.value->>'$.versionId'=b.version`).all(p,parent);
  if(!rows.length)return;
  const add=db.prepare('INSERT INTO film_scene_binding(revision,original,scene_set,slot,event,version,render) VALUES(?,?,?,?,?,?,?)');
  for(const row of rows){
    const cue=build.cinematic.cues.find(item=>item.event===row.event&&item.versionId===row.version);
    if(cue&&(cue.scene?.captions?.sha256??null)===row.track)
      add.run(id,row.original,row.scene_set,row.slot,row.event,row.version,row.render);
  }
}

// Studio keeps the exact game, exact scene set and the row the creator
// chose. This receipt never becomes part of the game's own file tree.
export function transfers(db,write,library,insertRevision){
  function copies(p,id){
    return db.prepare(`SELECT r.id,r.label,r.project_id AS projectId,p.title,count(*) AS count
      FROM film_scene_binding b JOIN film_scene_set s ON s.id=b.scene_set
      JOIN revision r ON r.id=b.revision JOIN project p ON p.id=r.project_id
      WHERE s.project=? AND s.id=? GROUP BY r.id ORDER BY r.rowid DESC`).all(p,id);
  }
  function origins(p,id){
    return db.prepare(`SELECT s.project,s.id,s.number,s.title,b.event,b.slot
      FROM film_scene_binding b JOIN film_scene_set s ON s.id=b.scene_set JOIN revision r ON r.id=b.revision
      WHERE r.project_id=? AND r.id=? ORDER BY b.slot,b.event`).all(p,id);
  }

  function keepGame({game,current,assignments,prepared,label,build},recheck){
    return write(()=>{
      recheck();
      const {projectId}=game;
      const revision=insertRevision(projectId,{label,destination:'browser',
        notes:'Scenes added to '+game.label+'. Try each action to the end and again with Skip. Check the next input.'},null,null,build,null,{sceneParent:game.id});
      for(const value of prepared.values())library.pinForScenes(projectId,value);
      const add=db.prepare(`INSERT INTO film_scene_binding(revision,original,scene_set,slot,event,version,render) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(revision,event) DO UPDATE SET original=excluded.original,scene_set=excluded.scene_set,
        slot=excluded.slot,version=excluded.version,render=excluded.render`);
      for(const {slot,event} of assignments){
        const item=prepared.get(current.entries[slot].source);
        add.run(revision,game.id,current.id,slot,event,item.version.id,item.render??null);
      }
      for(const cue of build.cinematic.cues){
        if(library.videoSource(projectId,cue.versionId).sha256!==cue.sha256)
          throw new StudioError('Check the selected videos and try again.',409);
      }
      return revision;
    });
  }
  return {copies,origins,keepGame};
}
