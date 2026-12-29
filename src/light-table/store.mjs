import {required,StudioError} from '../studio-fields.mjs';
import {fromCrew} from './crew.mjs';
import {fitPictures} from './spacing.mjs';
import {timeline} from './sequence.mjs';

export const lightSchema=`
  CREATE TABLE IF NOT EXISTS light_take(
    id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES project(id),
    family TEXT NOT NULL,parent TEXT REFERENCES light_take(id),edition INTEGER NOT NULL,
    name TEXT NOT NULL,pictures TEXT NOT NULL REFERENCES library_version(id),
    layout TEXT NOT NULL CHECK(json_valid(layout)),frames INTEGER NOT NULL,fps INTEGER NOT NULL,poses INTEGER NOT NULL,
    workflow TEXT REFERENCES crew_workflow(id),mission TEXT REFERENCES mission(id),created TEXT NOT NULL,
    UNIQUE(family,edition)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS light_project ON light_take(project_id,created DESC);
  CREATE INDEX IF NOT EXISTS light_pictures ON light_take(pictures);
  CREATE TABLE IF NOT EXISTS light_movie(
    source TEXT PRIMARY KEY REFERENCES light_take(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)),cut_id TEXT REFERENCES content_cut(id)
  ) STRICT;
  PRAGMA user_version=209;
`;
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
const check=(ok,m='Check this take and its project.',status=400)=>{if(!ok)throw new StudioError(m,status)};
const columns='id,family,parent,edition,name,frames,fps,poses,workflow,mission,created';

export function lightTakes(db,write,project,library,workflows){
  const movieQuery=db.prepare(`SELECT m.version_id AS id,v.asset_id AS asset,m.cut_id AS cut,
    v.sha256,v.size,p.version_id IS NOT NULL AS pinned
    FROM light_movie m JOIN light_take t ON t.id=m.source JOIN library_version v ON v.id=m.version_id
    LEFT JOIN project_library_version p ON p.project_id=t.project_id AND p.version_id=m.version_id
    WHERE t.project_id=? AND t.id=?`);
  const movie=(p,id)=>movieQuery.get(p,id)??null;
  const sourceQuery=db.prepare(`SELECT v.id,v.sha256,v.size FROM library_version v
    JOIN light_take t ON t.pictures=v.id WHERE t.project_id=? AND v.sha256=? LIMIT 1`);
  const source=(p,hash)=>sourceQuery.get(p,hash)??null;
  function open(p,id){
    const rec=db.prepare(`SELECT ${columns},pictures,layout FROM light_take WHERE project_id=? AND id=?`).get(p,id);
    check(rec,'Open a take in this project.',404);
    const version=db.prepare('SELECT id,size,sha256 FROM library_version WHERE id=?').get(rec.pictures);
    const plan=JSON.parse(rec.layout);
    delete rec.layout;delete rec.pictures;
    return {...rec,plan,version,movie:movie(p,id)};
  }
  function list(p,family){
    project(p);
    return db.prepare(`SELECT ${columns} FROM light_take WHERE project_id=? ${family?'AND family=?':''}
      ORDER BY created DESC,rowid DESC LIMIT 40`).all(p,...(family?[family]:[]));
  }
  function save(p,meta,data,file){
    const {id,parent,workflow,mission}=meta;
    check(uuid(id)&&(parent===null||uuid(parent))&&
      ((workflow===null&&mission===null)||(uuid(workflow)&&uuid(mission))));
    const name=required(meta.name,'Take name',72);
    check(name.isWellFormed()&&!/[\p{Cc}]/u.test(name),'Use a short name on one line.');
    const layout=JSON.stringify(data.plan),t=timeline(data.plan,data.count);
    return write(()=>{
      project(p);
      const seen=db.prepare('SELECT * FROM light_take WHERE id=?').get(id);
      const cached=source(p,data.sha256);
      if(seen){
        check(seen.project_id===p&&cached?.id===seen.pictures&&parent===seen.parent&&name===seen.name&&
          layout===seen.layout&&workflow===seen.workflow&&mission===seen.mission,
          'This save has different pictures or timing. Save a new version.',409);
        return {id,versionId:cached.id};
      }
      const previous=parent?open(p,parent):null;
      // A retitle or alignment edit can inherit the parent's proven timing
      // long after its discussion has left the crew's recent offers.
      const inherited=previous&&previous.workflow===workflow&&previous.mission===mission&&
        previous.fps===t.fps&&previous.poses===t.exposures.length&&
        previous.plan.rows.every((r,i)=>r.hold===t.exposures[i].hold);
      if(mission&&!inherited){
        const offer=fromCrew({workflows},p,workflow).proposals.find(row=>row.mission===mission);
        const fit=offer&&fitPictures(offer,t.exposures.length);
        check(fit&&offer.fps===t.fps&&fit.every((v,i)=>v.hold===t.exposures[i].hold),
          'This take does not use the selected team timing. Review the original proposal.',409);
      }
      const family=previous?.family??id;
      const edition=1+db.prepare('SELECT COALESCE(MAX(edition),0) AS n FROM light_take WHERE family=?').get(family).n;
      check(cached||file?.sha256===data.sha256&&file.size===data.bytes.length,'Check the picture set.',409);
      const versionId=cached?.id??library.saveLightPictures(p,name,data.count,file).versionId;
      db.prepare('INSERT INTO light_take VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,family,parent,edition,name,versionId,layout,t.frames,t.fps,t.exposures.length,workflow,mission,new Date().toISOString());
      return {id,versionId};
    });
  }
  function keep(p,id,file,report){
    return write(()=>{
      const rec=open(p,id),time=timeline(rec.plan,new Set(rec.plan.rows.map(r=>r.source)).size);
      const existing=movie(p,id);
      if(existing)return {versionId:existing.id};
      check(report.id===id&&report.frames===time.frames&&report.fps===time.fps&&report.width===time.width&&
        report.height===time.height&&report.bytes===file.size&&file.preview==='video/mp4','Check the exact Light table print.',409);
      const saved=library.saveLightMovie(p,rec,file);
      db.prepare('INSERT INTO light_movie VALUES (?,?,?,NULL)').run(id,saved.versionId,JSON.stringify(report));
      return saved;
    });
  }
  return {open,list,save,source,keep,movie};
}
