import {randomUUID} from 'node:crypto';
import {shotGames} from './game-store.mjs';
import {StudioError} from '../studio-fields.mjs';
import {readShot,startShot,uuid,gates,artLayer,initialCamera,imageRefs} from './model.mjs';

export const planeSchema=`
  CREATE TABLE IF NOT EXISTS plane_take(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, request TEXT NOT NULL,
    previous TEXT REFERENCES plane_take(id),
    name TEXT NOT NULL, frames INTEGER NOT NULL, fps INTEGER NOT NULL,
    shot TEXT NOT NULL CHECK(json_valid(shot)), created_at TEXT NOT NULL,
    UNIQUE(project_id,request), UNIQUE(project_id,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS plane_movie(
    source TEXT PRIMARY KEY REFERENCES plane_take(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)),
    cut_id TEXT REFERENCES content_cut(id)
  ) STRICT;
  PRAGMA user_version=215;
`;

const summary='id,version,previous,name,frames,fps,created_at';
function check(ok,message='Check this shot and its project.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function parsed(body){
  try{return readShot(body);}catch(error){throw new StudioError(error.message);}
}

export function projectPlanes(db,write,project,cels,library,insertRevision,images){
  function history(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT ${summary} FROM plane_take
      WHERE project_id=? AND version<? ORDER BY version DESC LIMIT 25`).all(p,before??Number.MAX_SAFE_INTEGER);
    return {rows:rows.slice(0,24),before:rows.length>24?rows[23].version:null};
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare(`SELECT ${summary},shot FROM plane_take WHERE project_id=? AND id=?`).get(p,id);
    check(row,'This shot is not part of the project.',404);
    return {...row,shot:parsed(JSON.parse(row.shot))};
  }
  // Only the exposed marks and their duration belong at the camera. Leave
  // timing notes, crew assignments and the rest of the drawing record behind.
  function drawing(p,id){
    const {clip,version,name,frames}=cels.open(p,id);
    const {size,paper,back,fps}=clip;
    return {id,version,name,frames,hasBack:back.length>0,clip:{size,paper,back,fps,
      poses:clip.poses.map(({hold,ink,paint})=>({hold,ink,paint}))}};
  }
  function checkImages(p,shot){
    const ids=imageRefs(shot);
    if(!ids.length)return;
    const pinned=new Set(images(p).map(row=>row.id));
    check(ids.every(id=>pinned.has(id)),'Pin the same Library PNG or JPEG to this project. Open the original version of the picture to restore the link.',409);
  }
  function sources(p,shot){
    checkImages(p,shot);
    const data={};
    for(const {source} of shot.layers){
      if(source.kind!=='drawing')continue;
      const item=data[source.cel]??=drawing(p,source.cel);
      check(source.channel!=='back'||item.hasBack,'Choose a drawing with a backdrop for that layer.');
    }
    return data;
  }
  function save(p,body){
    check(body&&typeof body==='object'&&Object.keys(body).length===3&&uuid(body.request)&&
      (body.previous===null||uuid(body.previous)));
    const {request,previous}=body,shot=parsed(body.shot),data=JSON.stringify(shot);
    return write(()=>{
      project(p);
      const retry=db.prepare('SELECT id,previous,shot FROM plane_take WHERE project_id=? AND request=?').get(p,request);
      if(retry){
        check(retry.previous===previous&&retry.shot===data,'This request already saved a different shot.',409);
        return open(p,retry.id);
      }
      if(previous!==null)open(p,previous);
      sources(p,shot);
      const id=randomUUID();
      const version=db.prepare('SELECT COALESCE(MAX(version),0)+1 AS n FROM plane_take WHERE project_id=?').get(p).n;
      db.prepare(`INSERT INTO plane_take(id,project_id,version,request,previous,name,frames,fps,shot,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?)`).run(id,p,version,request,previous,shot.name,shot.frames,shot.fps,data,new Date().toISOString());
      return open(p,id);
    });
  }
  function view(p,id,cel,empty){
    const saved=id?open(p,id):null;
    const row=cel?drawing(p,cel):null;
    const shot=saved?.shot??startShot(row&&{...row,paper:row.clip.paper,size:row.clip.size,fps:row.clip.fps});
    if(empty)Object.assign(shot,{name:'New shot',camera:[{...initialCamera}],layers:[artLayer('sky',5000,125)]});
    const labels=Object.fromEntries(Object.values(sources(p,shot)).map(({id,name,version})=>[id,{id,name,version}]));
    const {shot:content,...head}=saved??{};
    return {saved:saved?head:null,shot,labels,history:history(p),drawings:cels.page(p)};
  }
  function forPrint(p,id){
    const record=open(p,id);
    const layers=record.shot.layers.filter(l=>l.visible);
    const inputs=sources(p,{layers});
    const drawings=Object.fromEntries(Object.values(inputs).map(({id,clip})=>[id,clip]));
    return {...record,shot:{...record.shot,layers},drawings};
  }

  const statement=db.prepare(`SELECT m.source,m.version_id AS id,v.asset_id AS asset,m.cut_id AS cut,
    v.sha256,v.size,p.version_id IS NOT NULL AS pinned
    FROM plane_movie m JOIN plane_take s ON s.id=m.source
    JOIN library_version v ON v.id=m.version_id
    LEFT JOIN project_library_version p ON p.project_id=s.project_id AND p.version_id=m.version_id
    WHERE s.project_id=? AND s.id=?`);
  const find=(p,id)=>statement.get(p,id)??null;
  function keep(p,id,file,report){
    return write(()=>{
      const record=open(p,id);
      checkImages(p,{layers:record.shot.layers.filter(layer=>layer.visible)});
      const [width,height]=gates[record.shot.size];
      if(report.id!==id||report.frames!==record.frames||report.fps!==record.fps||
        report.width!==width||report.height!==height||file.preview!=='video/mp4'||
        file.filename!=='multiplane.mp4'||file.kind!=='video'||file.size!==report.bytes||
        !Number.isSafeInteger(file.size)||file.size<=0)throw new StudioError('Check this movie against the saved shot.',409);
      if(find(p,id))throw new StudioError('This version already has a movie. Reopen it.',409);
      const pin=library.savePlanesMovie(p,record,file);
      db.prepare('INSERT INTO plane_movie(source,version_id,report) VALUES(?,?,?)')
        .run(id,pin.versionId,JSON.stringify(report));
      return pin;
    });
  }
  const games=shotGames(db,write,{open,history,checkImages},insertRevision);
  return {open,history,save,drawing,view,forPrint,images,movies:{find,keep},games};
}
