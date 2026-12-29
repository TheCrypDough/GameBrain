import {required,StudioError} from '../studio-fields.mjs';
import {sheets} from './sheets.mjs';

export const motionShotSchema=`
  CREATE TABLE IF NOT EXISTS exposure_shot(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    workflow TEXT NOT NULL REFERENCES crew_workflow(id),
    style TEXT NOT NULL, edition INTEGER NOT NULL CHECK(edition>0), name TEXT NOT NULL,
    pictures TEXT NOT NULL REFERENCES library_version(id), recipe TEXT NOT NULL CHECK(json_valid(recipe)),
    created TEXT NOT NULL, UNIQUE(project_id,style,edition)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS exposure_shot_pictures ON exposure_shot(project_id,pictures);
  PRAGMA user_version=231;
`;

const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
function requireThat(ok,message='Check the name and version of this shot.',status=400){
  if(!ok)throw new StudioError(message,status);
}
export function shotInfo({id,name}){
  requireThat(uuid(id));
  const label=required(name,'Shot name',64);
  requireThat(label.isWellFormed()&&!/[\p{Cc}]/u.test(label),'Give this shot a short name on one line.');
  return {id,name:label};
}

const fields=`s.id,s.workflow,s.name,s.edition,s.created,
  s.recipe->>'$.settings.total' AS frames,s.recipe->>'$.settings.fps' AS fps,
  s.recipe->>'$.alternate.side' AS side`;

// A drawing set can be used in many different shots. Its clean PNGs
// live in the Library. All timing, track order and transforms stay here.
export function motionShots(db,write,workflows,library){
  const cache=db.prepare(`SELECT v.id,v.sha256,v.size FROM library_version v JOIN exposure_shot s
    ON s.pictures=v.id WHERE s.project_id=? AND v.sha256=? LIMIT 1`);
  const source=(p,hash)=>cache.get(p,hash);
  function style(p,workflow){
    const {key}=workflows.exposure.inspect(p,workflow);
    requireThat(Object.hasOwn(sheets,key),'Choose a Motion timing sheet in this project.');
    return key;
  }
  function list(p,key,before){
    requireThat(before===undefined||Number.isSafeInteger(before)&&before>0);
    return db.prepare(`SELECT ${fields} FROM exposure_shot s
      WHERE s.project_id=? AND s.style=? AND s.edition<? ORDER BY s.edition DESC LIMIT 24`)
      .all(p,key,before??Number.MAX_SAFE_INTEGER);
  }
  function open(p,key,id){
    requireThat(uuid(id));
    const item=db.prepare(`SELECT ${fields},s.recipe,s.pictures AS version,v.sha256,v.size
      FROM exposure_shot s JOIN library_version v ON s.pictures=v.id
      WHERE s.project_id=? AND s.style=? AND s.id=?`).get(p,key,id);
    requireThat(item,'Open a shot from this project and animation style.',404);
    return {version:{id:item.version,sha256:item.sha256,size:item.size},...JSON.parse(item.recipe)};
  }
  function save(p,workflow,key,info,data,file){
    const {name,id}=shotInfo(info);
    const {stock,settings,tracks,alternate}=data;
    const recipe=JSON.stringify({settings,tracks,alternate,plan:stock.plan});
    return write(()=>{
      requireThat(style(p,workflow)===key,'This assignment changed. Reopen the Motion editor.',409);
      const old=db.prepare('SELECT * FROM exposure_shot WHERE id=?').get(id);
      const existing=source(p,stock.sha256);
      if(old){
        requireThat(old.project_id===p&&old.workflow===workflow&&old.style===key&&old.name===name&&
          old.recipe===recipe&&old.pictures===existing?.id,'This save already has different pictures or timing.',409);
        return {id,versionId:old.pictures};
      }
      // A second process may have saved these pictures during validation.
      requireThat(!file&&existing||file&&file.sha256===stock.sha256&&file.size===stock.bytes.length,
        'The project pictures changed. Try this save again.',409);
      const versionId=existing?.id??library.saveMotionPictures(name,stock.count,file).versionId;
      const edition=db.prepare(`SELECT COALESCE(MAX(edition),0)+1 AS n FROM exposure_shot
        WHERE project_id=? AND style=?`).get(p,key).n;
      db.prepare('INSERT INTO exposure_shot VALUES(?,?,?,?,?,?,?,?,?)')
        .run(id,p,workflow,key,edition,name,versionId,recipe,new Date().toISOString());
      return {id,versionId};
    });
  }
  return {style,list,open,source,save};
}
