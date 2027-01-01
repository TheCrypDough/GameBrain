import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {portableMediaLimit} from '../film-pack/portable-player.mjs';
import {uuid,readDesign} from './model.mjs';

export const titlesSchema=`
  CREATE TABLE IF NOT EXISTS opening_title(
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    number INTEGER NOT NULL CHECK(number>0),
    parent TEXT REFERENCES opening_title(id),
    picture TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    design TEXT NOT NULL CHECK(json_valid(design)),
    proof TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(project_id,number)
  ) STRICT;
  PRAGMA user_version=263;
`;

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const bad=(message='Open a title from this project.',code=404)=>{throw new StudioError(message,code);};
const movieChoice=`FROM project_library_version p
  JOIN library_version v ON v.id=p.version_id JOIN library_asset a ON a.id=v.asset_id
  WHERE p.project_id=? AND a.kind='video' AND v.preview IN ('video/mp4','video/webm') AND v.size BETWEEN 1 AND ${portableMediaLimit}`;
const select=`SELECT t.*,v.sha256,v.asset_id AS asset,v.size,v.preview,
  EXISTS(SELECT 1 FROM project_library_version p WHERE p.project_id=t.project_id AND p.version_id=v.id) AS pinned
  FROM opening_title t JOIN library_version v ON v.id=t.picture WHERE t.project_id=?`;
const stamp=(p,id,parent,n,serialized,picture,hash,source)=>digest(['title/v1',p,id,parent,n,serialized,picture,hash,source]);

export function openingTitles(db,write,project,library,levels,art){
  function movie(p,id){
    return db.prepare('SELECT v.id,v.sha256,v.size,v.preview,v.label,a.title '+movieChoice+' AND v.id=?').get(p,id)
      ??bad('Pin this exact film in the project. Choose an MP4 or WebM up to 96 MiB.',409);
  }
  function references(p,design){
    const {kind,target,image}=design;
    const still=image&&art.pinnedImage(p,image);
    if(still&&(!['image/jpeg','image/png'].includes(still.preview)||still.size>4194304))bad('Check the original picture.',409);
    const film=kind==='film'?movie(p,target):null;
    const level=kind==='game'?levels.open(p,target):null;
    const source=[still?.sha256,film?.sha256,level&&digest(db.prepare('SELECT settings FROM level_take WHERE project_id=? AND id=?').get(p,target).settings)];
    return {film,level,still,source};
  }
  function open(p,id){
    if(!uuid(id))bad();
    const row=db.prepare(select+' AND t.id=?').get(p,id);
    if(!row)bad();
    if(!row.pinned)bad('Pin this title picture again to reopen it.',409);
    const design=readDesign(JSON.parse(row.design));
    if(!design||JSON.stringify(design)!==row.design||row.preview!=='image/png')bad('Check the title in a backup.',409);
    const {source,level,film,still}=references(p,design);
    if(stamp(p,id,row.parent,row.number,row.design,row.picture,row.sha256,source)!==row.proof)
      bad('Check the original title, picture and source in a backup.',409);
    const picture={id:row.picture,asset:row.asset,sha256:row.sha256,preview:row.preview,size:row.size};
    return {id,number:row.number,parent:row.parent,picture,design,level,film,still,proof:row.proof};
  }
  function validate(p,data){
    const design=readDesign(data?.design);
    if(!design||!uuid(data.id)||data.parent!==null&&!uuid(data.parent))bad('Check the title and its choices.',400);
    if(data.parent&&!db.prepare('SELECT 1 FROM opening_title WHERE id=? AND project_id=?').get(data.parent,p))bad();
    if(!db.prepare('SELECT 1 FROM project WHERE id=?').get(p))bad();
    return {design,...references(p,design)};
  }
  function keep(p,data,file,original){
    return write(()=>{
      const {id,parent}=data;
      const {design,source}=validate(p,data);
      if(JSON.stringify(original)!==JSON.stringify(source))bad('The source changed. Reopen it and check the design.',409);
      const prior=db.prepare('SELECT project_id FROM opening_title WHERE id=?').get(id);
      if(prior){
        if(prior.project_id!==p)bad();
        const current=open(p,id);
        if(current.picture.sha256!==file.sha256||current.parent!==parent||JSON.stringify(current.design)!==JSON.stringify(design))
          bad('This save belongs to another title. Open it before saving another.',409);
        return {assetId:current.picture.asset,versionId:current.picture.id};
      }
      const n=db.prepare('SELECT COALESCE(MAX(number),0)+1 AS n FROM opening_title WHERE project_id=?').get(p).n;
      const item=library.saveOpeningTitle(p,n,design.title,file);
      const serialized=JSON.stringify(design);
      db.prepare('INSERT INTO opening_title VALUES(?,?,?,?,?,?,?,?)').run(
        id,p,n,parent,item.versionId,serialized,stamp(p,id,parent,n,serialized,item.versionId,file.sha256,source),new Date().toISOString());
      return item;
    });
  }
  // A private recovery view can link back to the exact Library version,
  // even after its project pin is removed. It never substitutes new media.
  function missing(p,id){
    const row=db.prepare(select+' AND t.id=?').get(p,id);
    if(!row)return [];
    const design=readDesign(JSON.parse(row.design));
    if(!design)return [];
    const find=db.prepare(`SELECT v.id,v.asset_id AS asset,a.title,v.label
      FROM library_version v JOIN library_asset a ON a.id=v.asset_id WHERE v.id=?
      AND NOT EXISTS(SELECT 1 FROM project_library_version p WHERE p.project_id=? AND p.version_id=v.id)`);
    return [['Title picture',row.picture],['Source picture',design.image],['Film',design.kind==='film'&&design.target]]
      .flatMap(([role,key])=>{
        const item=key&&find.get(key,p);
        return item?[{role,...item}]:[];
      });
  }
  // Only the Studio build record links the playable bytes to the source.
  function games(p,id,label=null){
    return db.prepare(`SELECT r.id,r.label,b.build ->> '$.files[0].sha256' AS sha256
      FROM revision r JOIN revision_web_build b ON b.revision_id=r.id
      JOIN opening_title t ON t.id=b.build->>'$.openingGame.id' AND t.proof=b.build->>'$.openingGame.proof'
      WHERE r.project_id=? AND t.project_id=r.project_id AND t.id=?
        AND b.build->>'$.provenance.source'='title-game' AND (? IS NULL OR r.label=?)
      ORDER BY r.rowid DESC LIMIT 8`).all(p,id,label,label);
  }
  return {open,validate,keep,missing,games,choices(p){
    project(p);
    const movies=db.prepare('SELECT v.id,v.label,a.title '+movieChoice+' ORDER BY p.rowid DESC').all(p);
    const games=db.prepare(`SELECT id,genre,version,settings->>'$.title' AS title FROM level_take
      WHERE project_id=? ORDER BY rowid DESC`).all(p);
    const titles=db.prepare(`SELECT id,number,design->>'$.title' AS title,design->>'$.kind' AS kind,parent,picture
      FROM opening_title WHERE project_id=? ORDER BY number DESC`).all(p);
    return {movies,games,titles};
  }};
}
