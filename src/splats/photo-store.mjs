import { createHash } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { photoLimit } from './photo-worker.mjs';

export const photoSchema=`
  CREATE TABLE IF NOT EXISTS photo_splat (
    capture TEXT PRIMARY KEY REFERENCES library_version(id),
    project_id TEXT NOT NULL REFERENCES project(id),
    original TEXT NOT NULL REFERENCES library_version(id),
    supplied TEXT REFERENCES library_version(id),
    depth TEXT NOT NULL REFERENCES library_version(id),
    recipe TEXT NOT NULL CHECK(json_valid(recipe)), fingerprint TEXT NOT NULL,
    UNIQUE(project_id, fingerprint)
  ) STRICT;
  PRAGMA user_version=139;
`;
const missing=()=>new StudioError('Pin this exact image in this project and try again.',409);
const query=`SELECT v.*,a.title FROM project_library_version p
  JOIN library_version v ON v.id=p.version_id JOIN library_asset a ON a.id=v.asset_id
  WHERE p.project_id=? AND v.preview IN ('image/jpeg','image/png','image/webp') AND v.size BETWEEN 1 AND ${photoLimit}`;

export function photoLibrary(db,write,project,saveVersion,pinVersion){
  function source(p,id){
    const row=db.prepare(query+' AND v.id=?').get(p,id);
    if(!row)throw missing();
    return row;
  }
  const pinned=(p,id)=>db.prepare('SELECT * FROM project_library_version WHERE project_id=? AND version_id=?').get(p,id);
  const version=id=>db.prepare('SELECT * FROM library_version WHERE id=?').get(id);
  function get(p,id){
    const row=db.prepare('SELECT * FROM photo_splat WHERE project_id=? AND capture=?').get(p,id);
    if(!row||!pinned(p,id))return null;
    const image=key=>key&&pinned(p,key)?version(key):null;
    return {capture:version(id),original:image(row.original),supplied:image(row.supplied),
      depth:image(row.depth),recipe:JSON.parse(row.recipe)};
  }
  function keep(p,{info,pin,recipe},files){
    return write(()=>{
      project(p);
      const {capture,depth,original,supplied}=files;
      if(pin&&source(p,pin.id).sha256!==pin.sha256)throw missing();
      if(!!original===!!pin||original&&original.kind!=='image'||supplied&&supplied.kind!=='image'||
        depth?.preview!=='image/png'||capture?.filename!=='photo.ply')throw missing();
      const fingerprint=createHash('sha256').update(JSON.stringify([info,pin?.id??null,
        (original??pin).sha256,supplied?.sha256,depth.sha256,capture.sha256,recipe])).digest('hex');
      const prior=db.prepare('SELECT * FROM photo_splat WHERE project_id=? AND fingerprint=?').get(p,fingerprint);
      if(prior){
        const keys=[prior.capture,prior.depth,prior.original,prior.supplied].filter(Boolean);
        if(keys.some(key=>!pinned(p,key)))throw new StudioError('This version exists. Pin its files again in Library.',409);
        return keys.map(key=>({assetId:version(key).asset_id,versionId:key}));
      }
      function keepFile(label,file){
        const saved=saveVersion(null,{...info,title:info.title+' · '+label,label,
          tool:'GameBrain · Single photo'},file);
        pinVersion(p,saved.versionId);
        return saved;
      }
      const result=[keepFile('Photo splat',capture),keepFile('Depth preview',depth)];
      if(original)result.push(keepFile('Photograph',original));
      if(supplied)result.push(keepFile('Depth source',supplied));
      db.prepare('INSERT INTO photo_splat VALUES(?,?,?,?,?,?,?)').run(capture.id,p,(pin??original).id,
        supplied?.id??null,depth.id,JSON.stringify(recipe),fingerprint);
      return result;
    });
  }
  return {source,keep,get,choices:p=>db.prepare(query+' ORDER BY p.rowid DESC LIMIT 80').all(p)};
}
