import {StudioError} from '../studio-fields.mjs';
import {recipe,moves} from './motion.mjs';

export const titleMoviesSchema=`
  CREATE TABLE IF NOT EXISTS title_movie(
    title_id TEXT NOT NULL REFERENCES opening_title(id),
    move TEXT NOT NULL, seconds INTEGER NOT NULL CHECK(seconds BETWEEN 2 AND 8),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)),
    cut_id TEXT REFERENCES content_cut(id),
    lead_id TEXT REFERENCES content_cut(id),
    PRIMARY KEY(title_id,move,seconds)
  ) STRICT;
  PRAGMA user_version=264;
`;

const rows=`SELECT v.id,v.asset_id AS asset,v.sha256,v.size,m.move,m.seconds,
  m.cut_id AS cut,m.lead_id AS lead,p.version_id IS NOT NULL AS pinned
  FROM title_movie m JOIN opening_title o ON o.id=m.title_id
  JOIN library_version v ON v.id=m.version_id
  LEFT JOIN project_library_version p ON p.project_id=o.project_id AND p.version_id=v.id
  WHERE o.project_id=? AND m.title_id=?`;

export function titleMovies(db,write,library){
  const all=(p,id)=>db.prepare(rows+' ORDER BY m.rowid DESC').all(p,id);
  const find=(p,id,move,seconds)=>db.prepare(rows+' AND m.move=? AND m.seconds=?').get(p,id,move,seconds)??null;
  function keep(p,saved,move,seconds,file,report){
    return write(()=>{
      const plan=recipe(move,seconds),{id}=saved;
      if(!plan||!report||report.id!==id||!['width','height','fps','frames'].every(k=>report[k]===plan[k])||
        file.preview!=='video/mp4'||file.filename!=='title.mp4'||file.kind!=='video'||
        !Number.isSafeInteger(file.size)||file.size<=0||file.size!==report.bytes)
        throw new StudioError('The movie does not match the selected title treatment.',409);
      const row=db.prepare('SELECT design,number,proof FROM opening_title WHERE project_id=? AND id=?').get(p,id);
      if(!row||row.proof!==saved.proof||find(p,id,move,seconds))
        throw new StudioError('Reopen the saved title and try again.',409);
      const label='Opening '+row.number+' · '+moves[move]+' · '+seconds+'s · 24 fps';
      const asset=library.saveTitleMovie(p,JSON.parse(row.design).title,label,file);
      db.prepare('INSERT INTO title_movie(title_id,move,seconds,version_id,report) VALUES(?,?,?,?,?)')
        .run(id,move,seconds,asset.versionId,JSON.stringify(report));
      return asset;
    });
  }
  return {all,find,keep};
}
