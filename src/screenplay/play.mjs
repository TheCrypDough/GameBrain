import {readScriptSelection} from './shots.mjs';

// A play adaptation may evolve independently after the first save. Only
// its origin points back to production. It never approves the new take.
export const screenplayPlaySchema=`
  CREATE TABLE IF NOT EXISTS screenplay_play (
    story TEXT PRIMARY KEY REFERENCES beat_take(id),
    decision TEXT NOT NULL REFERENCES screenplay_decision(id),
    revision TEXT NOT NULL,scene TEXT NOT NULL,
    start INTEGER NOT NULL CHECK(start>=0),
    end INTEGER NOT NULL CHECK(end>start AND end-start<=900),
    FOREIGN KEY(revision,scene) REFERENCES screenplay_scene(revision,key)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS script_plays ON screenplay_play(revision,scene);
  PRAGMA user_version=241;
`;

export function savePlayOrigin(db,id,script){
  db.prepare('INSERT INTO screenplay_play(story,decision,revision,scene,start,end) VALUES(?,?,?,?,?,?)')
    .run(id,script.decision,script.revision,script.key,script.start,script.end);
}

export function playPath(db,p,story){
  const row=db.prepare(`SELECT r.decision,r.scene,r.start,r.end FROM screenplay_play r
    JOIN beat_take b ON b.id=r.story WHERE b.project_id=? AND r.story=?`).get(p,story);
  return row&&['script',row.decision,row.scene,row.start,row.end].join('.');
}

export function playOrigin(db,p,story){
  const path=playPath(db,p,story);
  if(!path)return null;
  const {revision,key,position,version,start,end,current}=readScriptSelection(db,p,path,true);
  return {revision,key,position,version,start,end,current};
}

export function scriptPlays(db,p,revision){
  return db.prepare(`SELECT r.decision,r.scene,r.start,r.end,r.story,t.id,t.version,json_extract(t.content,'$.title') AS title
    FROM screenplay_play r JOIN beat_take t ON t.story=r.story
    WHERE t.project_id=? AND r.revision=? AND t.version=(SELECT max(version) FROM beat_take WHERE story=r.story)
    ORDER BY t.rowid DESC`).all(p,revision);
}
