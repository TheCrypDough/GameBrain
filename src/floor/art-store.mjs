import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

// A project can use one private still. Keep the change token even after
// clearing it so an older tab cannot restore a prior choice on its own.
export const homeArtSchema=`
  CREATE TABLE IF NOT EXISTS project_home_art (
    project_id TEXT PRIMARY KEY REFERENCES project(id),
    token TEXT NOT NULL,
    version_id TEXT REFERENCES library_version(id),
    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 10)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS remove_home_art AFTER DELETE ON project_library_version
  BEGIN
    UPDATE project_home_art SET token=lower(hex(randomblob(16))),version_id=NULL,position=5
      WHERE project_id=OLD.project_id AND version_id=OLD.version_id;
  END;
  PRAGMA user_version=262;
`;

export function projectArt(db,write,art){
  function current(p){
    return db.prepare(`SELECT h.token,h.position,h.version_id AS version,a.title,v.label
      FROM project_home_art h LEFT JOIN library_version v ON v.id=h.version_id
      LEFT JOIN library_asset a ON a.id=v.asset_id WHERE h.project_id=?`).get(p)
      ??{token:'',position:5,version:null};
  }
  function picture(p,id){
    const v=art.pinnedImage(p,id);
    if(!['image/jpeg','image/png'].includes(v.preview)||v.size<16||v.size>4194304)
      throw new StudioError('Choose a pinned PNG or JPEG up to 4 MiB.',409);
    return v;
  }
  return {current,picture,options(p,n){
    return db.prepare(`SELECT v.id,v.label,a.title FROM project_library_version p
      JOIN library_version v ON v.id=p.version_id JOIN library_asset a ON a.id=v.asset_id
      WHERE p.project_id=? AND a.kind='image' AND v.preview IN ('image/png','image/jpeg')
        AND v.size BETWEEN 16 AND 4194304 ORDER BY p.rowid DESC LIMIT 7 OFFSET ?`).all(p,(n-1)*6);
  },choose(p,prior,version,position=5){
    return write(()=>{
      if(current(p).token!==prior)throw new StudioError('Your project art changed. Open the latest choice and try again.',409);
      if(!Number.isInteger(position)||position<0||position>10)throw new StudioError('Check the crop position.');
      if(version!==null)picture(p,version);
      db.prepare(`INSERT INTO project_home_art(project_id,token,version_id,position) VALUES(?,?,?,?)
        ON CONFLICT(project_id) DO UPDATE SET token=excluded.token,
          version_id=excluded.version_id,position=excluded.position`).run(p,randomUUID(),version,position);
    });
  }};
}
