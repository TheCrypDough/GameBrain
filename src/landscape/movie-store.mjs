import {StudioError} from '../studio-fields.mjs';
import {totalFrames,fps} from './shots.mjs';

export const landscapeMovieSchema=`
  CREATE TABLE IF NOT EXISTS landscape_movie(
    take TEXT PRIMARY KEY REFERENCES landscape_take(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)),
    cut_id TEXT REFERENCES content_cut(id)
  ) STRICT;
  PRAGMA user_version=205;
`;

export function landscapeMovies(db,write,landscapes,library){
  function record(p,id){
    const {title,version,data}=landscapes.open(p,id);
    if(!data.shots?.length)throw new StudioError('Frame a shot and save a version before rendering.',409);
    return {id,title,version,data,width:1280,height:720,fps,frames:totalFrames(data.shots)};
  }
  function find(p,id){
    return db.prepare(`SELECT v.id,v.asset_id AS asset,m.cut_id AS cut,v.sha256,v.size,
      a.version_id IS NOT NULL AS pinned FROM landscape_movie m
      JOIN landscape_take l ON l.id=m.take JOIN library_version v ON v.id=m.version_id
      LEFT JOIN project_library_version a ON a.project_id=l.project_id AND a.version_id=v.id
      WHERE l.project_id=? AND l.id=?`).get(p,id)??null;
  }
  function keep(p,id,file,report){
    return write(()=>{
      const take=record(p,id);
      if(!['id','width','height','fps','frames'].every(k=>report[k]===take[k])||
         file.preview!=='video/mp4'||file.filename!=='landscape.mp4'||file.kind!=='video'||
         !Number.isSafeInteger(file.size)||file.size<=0||file.size!==report.bytes)
        throw new StudioError('The movie does not match these saved shots.',409);
      if(find(p,id))throw new StudioError('This landscape already has a movie.',409);
      const pin=library.saveLandscapeMovie(p,take,file);
      db.prepare('INSERT INTO landscape_movie(take,version_id,report) VALUES (?,?,?)')
        .run(id,pin.versionId,JSON.stringify(report));
      return pin;
    });
  }
  return {record,find,keep};
}
