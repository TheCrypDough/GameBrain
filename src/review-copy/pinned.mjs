import {StudioError,required} from '../studio-fields.mjs';

export const pinReviewSchema=`
  CREATE TABLE IF NOT EXISTS pin_review(
    project_id TEXT NOT NULL REFERENCES project(id),
    pin TEXT NOT NULL REFERENCES library_version(id),
    revision_id TEXT NOT NULL UNIQUE REFERENCES revision(id),
    PRIMARY KEY(project_id,pin)
  ) STRICT;
  PRAGMA user_version=274;
`;
const changed=()=>new StudioError('Check the selected video and reopen its current Library version.',409);

export function pinReviewStore(db,write,library,insertRevision){
  function source(p,key){
    const v=library.videoSource(p,key,{optional:true});
    if(!v)throw new StudioError('Choose a video pinned to this project.',404);
    const file=library.version(v.asset_id,key);
    if(!['video/mp4','video/webm'].includes(file.preview))throw changed();
    return {...file,title:v.title};
  }
  function find(p,key){
    const saved=db.prepare(`SELECT r.id,r.label,v.type,v.size,v.sha256,v.id AS media,
      f.size AS source_size,f.sha256 AS source_hash,f.preview
      FROM pin_review s JOIN revision r ON r.id=s.revision_id AND s.project_id=r.project_id
      JOIN revision_preview v ON v.revision_id=r.id JOIN library_version f ON f.id=s.pin
      WHERE s.project_id=? AND s.pin=?`).get(p,key);
    if(!saved)return null;
    const {id,label,type,size,sha256,media,source_size,source_hash,preview}=saved;
    if(sha256!==source_hash||size!==source_size||type!==preview)throw changed();
    return {id,label,media:{id:media,type,size,sha256}};
  }
  function original(p,revision){
    return db.prepare(`SELECT s.pin, (l.version_id IS NOT NULL) AS pinned
      FROM pin_review s JOIN revision r ON r.id=s.revision_id AND s.project_id=r.project_id
      JOIN library_version f ON f.id=s.pin JOIN revision_preview v ON v.revision_id=r.id
      LEFT JOIN project_library_version l ON l.project_id=s.project_id AND l.version_id=s.pin
      WHERE s.project_id=? AND r.id=? AND v.type=f.preview AND v.size=f.size AND v.sha256=f.sha256`).get(p,revision);
  }
  function keep(p,key,fields,media){
    return write(()=>{
      const file=source(p,key);
      if(fields.digest!==file.sha256||media.sha256!==file.sha256||media.type!==file.preview||media.size!==file.size)throw changed();
      const already=find(p,key);
      if(already)return {...already,created:false};
      const label=required(fields.label,'Revision name',80);
      const notes=fields.focus?.trim()?required(fields.focus,'Review question',600):
        'Private screening from the project Library. Which moment would you change first?';
      const id=insertRevision(p,{label,notes,destination:'watch'},null,media);
      db.prepare('INSERT INTO pin_review VALUES(?,?,?)').run(p,key,id);
      return {id,created:true};
    });
  }
  return {source,find,keep,original};
}

export async function attachScreening(p,key,fields,{store,libraryFiles,reviewMedia,check,response}){
  if(fields.confirm!=='yes')throw new StudioError('Confirm this private screening first.');
  if(!reviewMedia?.attachPin||!libraryFiles)throw new StudioError('Enable private review storage and the Library.',409);
  const screenings=store.pinReviews,source=screenings.source(p,key);
  if(source.sha256!==fields.digest)throw changed();
  const live=()=>{
    check();
    if(response.destroyed)throw new StudioError('Reopen this screening to check its status.',409);
  };
  live();
  const old=screenings.find(p,key);
  if(old)await libraryFiles.verify(source);
  const saved=old??await reviewMedia.attachPin(libraryFiles,source,async media=>{
    live();
    await reviewMedia.measureVideo(media);
    live();
    return screenings.keep(p,key,fields,media);
  });
  if(!saved.created){
    await reviewMedia.verify(saved.media);
    live();
    if(screenings.source(p,key).sha256!==fields.digest)throw changed();
  }
  return saved.id;
}
