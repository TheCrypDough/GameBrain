import {StudioError} from '../studio-fields.mjs';
import {formats} from './model.mjs';

export const movieSchema=`
  CREATE TABLE IF NOT EXISTS cel_movie(
    source TEXT PRIMARY KEY REFERENCES cel_version(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)),
    cut_id TEXT REFERENCES content_cut(id)
  ) STRICT;
  PRAGMA user_version=177;
`;

export function celMovies(db,write,cels,library){
  const statement=db.prepare(`SELECT m.source,m.version_id AS id,v.asset_id AS asset,m.cut_id AS cut,
    v.sha256,v.size,p.version_id IS NOT NULL AS pinned
    FROM cel_movie m JOIN cel_version s ON s.id=m.source
    JOIN library_version v ON v.id=m.version_id
    LEFT JOIN project_library_version p ON p.project_id=s.project_id AND p.version_id=m.version_id
    WHERE s.project_id=? AND s.id=?`);
  const find=(p,id)=>statement.get(p,id)??null;
  function keep(p,id,file,report){
    return write(()=>{
      const record=cels.open(p,id);
      const [width,height]=formats[record.clip.size];
      if(report.id!==id||report.frames!==record.frames||report.fps!==record.fps||
        report.width!==width||report.height!==height||file.preview!=='video/mp4'||
        file.filename!=='animation.mp4'||file.kind!=='video'||file.size!==report.bytes||
        !Number.isSafeInteger(file.size)||file.size<=0)throw new StudioError('Check this movie against the saved action.',409);
      if(find(p,id))throw new StudioError('This version already has a movie. Reopen it.',409);
      const pin=library.saveCelMovie(p,record,file);
      db.prepare('INSERT INTO cel_movie(source,version_id,report) VALUES(?,?,?)')
        .run(id,pin.versionId,JSON.stringify(report));
      return pin;
    });
  }
  return {find,keep};
}
