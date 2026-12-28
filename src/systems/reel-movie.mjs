import {StudioError} from '../studio-fields.mjs';

export const playthroughSchema=`
  CREATE TABLE IF NOT EXISTS system_movie(
    film TEXT PRIMARY KEY REFERENCES system_reel(id), version_id TEXT UNIQUE NOT NULL REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)), cut_id TEXT REFERENCES content_cut(id)
  ) STRICT;
  PRAGMA user_version=182;
`;
export function playthroughMovies(db,write,reels,library){
  const lookup=db.prepare(`SELECT m.film,m.version_id AS id,v.asset_id AS asset,v.sha256,v.size,m.cut_id AS cut,
    p.version_id IS NOT NULL AS pinned FROM system_movie m JOIN system_reel r ON r.id=m.film
    JOIN system_version s ON s.id=r.source JOIN library_version v ON v.id=m.version_id
    LEFT JOIN project_library_version p ON p.project_id=s.project_id AND p.version_id=v.id
    WHERE s.project_id=? AND r.source=? AND m.film=?`);
  const find=(p,source,id)=>lookup.get(p,source,id)??null;
  function keep(p,source,id,file,report){
    return write(()=>{
      const movie=reels.open(p,source,id);
      const {frames,fps,width,height,shots}=movie.plan;
      if(report.id!==id||report.frames!==frames||report.fps!==fps||report.width!==width||report.height!==height||
        file.preview!=='video/mp4'||file.filename!=='playthrough.mp4'||file.kind!=='video'||file.size!==report.bytes||
        !Number.isSafeInteger(file.size)||file.size<1)throw new StudioError('Check the rendered movie against its saved film.',409);
      if(find(p,source,id))throw new StudioError('This movie is already available. Reopen the saved film.',409);
      const pin=library.savePlaythroughMovie(p,movie,file);
      const evidence={...report,boundaries:[0,...shots.map(s=>s.end)]};
      db.prepare('INSERT INTO system_movie(film,version_id,report) VALUES(?,?,?)').run(id,pin.versionId,JSON.stringify(evidence));
      return pin;
    });
  }
  return {find,keep};
}

export async function finish(p,source,id,tools){
  const {store,request,response,formData,reply,filmPrinter,libraryFiles,check}=tools;
  const record=store.systemReels.open(p,source,id);
  const saved=store.systemMovies.find(p,source,id);
  const key='playthrough-'+id;
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The editor has disconnected.',409);
  }
  if(request.method!=='POST')throw new StudioError('Choose an action on the film page.',405);
  if(!libraryFiles)throw new StudioError('Enable the local Library on this host.',409);
  const {action}=await formData(request,64,['action']);
  current();
  if(!['print','progress','pin','cut'].includes(action))throw new StudioError('Choose a valid film action.');
  if(action==='progress')return reply(response,filmPrinter?.progress(key)??{});
  if(saved){
    await libraryFiles.verify(saved);
    current();
    if(action==='pin')store.library.pin(p,saved.asset,saved.id);
    if(action==='cut')store.content.fromPlaythrough(p,id);
  }else{
    if(action!=='print')throw new StudioError('Render the saved film first.',409);
    if(!filmPrinter?.ready)throw new StudioError('Enable local film rendering on the Studio host.',409);
    await filmPrinter.playthrough({key,record,check:current,
      save:(file,report)=>libraryFiles.retainGeneratedFiles([file],([copy])=>{
        current();
        return [store.systemMovies.keep(p,source,id,copy,report)];
      })});
  }
  return reply(response,store.systemMovies.find(p,source,id));
}
