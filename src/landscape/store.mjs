import {StudioError,required} from '../studio-fields.mjs';
import {validSelection,verifyChoices} from '../figure/proposals.mjs';
import {landKind,readLand,readView} from './plan.mjs';
import {shotData} from './shots.mjs';
import {landscapeCrew} from './crew.mjs';

export const landscapeSchema=`
  CREATE TABLE IF NOT EXISTS landscape_take(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    series TEXT NOT NULL, version INTEGER NOT NULL,
    previous TEXT REFERENCES landscape_take(id), copied TEXT REFERENCES landscape_take(id),
    workflow TEXT REFERENCES crew_workflow(id), title TEXT NOT NULL,
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    credits TEXT NOT NULL CHECK(json_valid(credits)), created_at TEXT NOT NULL,
    UNIQUE(series,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS landscape_project ON landscape_take(project_id);
  CREATE INDEX IF NOT EXISTS landscape_work ON landscape_take(workflow);
  PRAGMA user_version=203;
`;

export const landscapeBuildSchema=`
  CREATE TABLE IF NOT EXISTS landscape_build(
    take TEXT PRIMARY KEY REFERENCES landscape_take(id),
    revision_id TEXT UNIQUE NOT NULL REFERENCES revision(id)
  ) STRICT;
  PRAGMA user_version=204;
`;

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
function check(ok,message='Review the landscape settings.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function frameOf(data){
  try{
    const land=readLand(data);
    const {clock,position}=readView(data);
    if(!position)throw new Error('Choose a camera position.');
    return {kind:landKind,land,frame:{...position,clock},...shotData(data)};
  }catch(error){throw new StudioError(error.message);}
}
const labels='id,series,title,version,created_at';

export function landscapeStudio(db,write,project,workflows,insertRevision){
  function history(p,before=null){
    project(p);
    let cursor=Number.MAX_SAFE_INTEGER;
    if(before!==null){
      check(uuid(before));
      const found=db.prepare('SELECT rowid AS n FROM landscape_take WHERE project_id=? AND id=?').get(p,before);
      check(found,'Open the history of this project.',404);
      cursor=found.n;
    }
    const rows=db.prepare(`SELECT ${labels} FROM landscape_take
      WHERE project_id=? AND rowid<? ORDER BY rowid DESC LIMIT 13`).all(p,cursor);
    return {rows:rows.slice(0,12),before:rows.length>12?rows[11].id:null};
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare('SELECT * FROM landscape_take WHERE project_id=? AND id=?').get(p,id);
    check(row,'Open a saved landscape in this project.',404);
    const {settings,credits,...meta}=row;
    const latest=db.prepare('SELECT id FROM landscape_take WHERE project_id=? AND series=? ORDER BY version DESC LIMIT 1').get(p,row.series);
    return {...meta,latest:latest.id,data:frameOf(JSON.parse(settings)),credits:JSON.parse(credits)};
  }
  const source=(p,id)=>landscapeCrew(workflows,p,new URLSearchParams({from:id}));
  function save(p,input){
    check(input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).length===7);
    const {id,previous,copied,workflow,data,sources}=input;
    check(uuid(id)&&(previous===null||uuid(previous))&&(copied===null||previous===null&&uuid(copied))
      &&(workflow===null||uuid(workflow)));
    const title=required(input.title,'Landscape title',84);
    const state=frameOf(data);
    validSelection(sources,11);
    const settings=JSON.stringify(state);
    return write(()=>{
      project(p);
      const same=db.prepare('SELECT * FROM landscape_take WHERE id=?').get(id);
      if(same){
        check(same.project_id===p&&same.previous===previous&&same.copied===copied&&same.title===title&&
          same.workflow===workflow&&same.settings===settings&&
          JSON.stringify(JSON.parse(same.credits).map(item=>item.token))===JSON.stringify(sources),
          'These changes need their own version.',409);
        return open(p,id);
      }
      const parent=previous||copied?open(p,previous||copied):null;
      if(previous)check(previous===parent.latest,'A newer version exists. Save a copy to keep your changes.',409);
      if(parent?.workflow)check(workflow!==null,'Keep the link to a landscape workflow.');
      const crew=workflow?source(p,workflow):null;
      const credits=verifyChoices(crew?.runs??[],parent?.credits??[],sources,state.land);
      db.prepare('INSERT INTO landscape_take VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,previous?parent.series:id,previous?parent.version+1:1,previous,copied,workflow,title,
          settings,JSON.stringify(credits),new Date().toISOString());
      return open(p,id);
    });
  }
  function view(p,id,query){
    const saved=id?open(p,id):null;
    const crew=query.size?landscapeCrew(workflows,p,query):saved?.workflow?source(p,saved.workflow):null;
    return {saved,crew,history:history(p),apply:query.get('from')};
  }
  function original(p,revision){
    return Boolean(db.prepare(`SELECT 1 FROM landscape_build b JOIN landscape_take t ON t.id=b.take
      JOIN revision r ON r.id=b.revision_id WHERE t.project_id=? AND r.project_id=t.project_id AND b.revision_id=?`)
      .get(p,revision));
  }
  function built(p,id){
    return db.prepare(`SELECT b.revision_id FROM landscape_build b JOIN landscape_take t ON t.id=b.take
      JOIN revision r ON r.id=b.revision_id WHERE t.project_id=? AND r.project_id=t.project_id AND t.id=?`)
      .get(p,id)?.revision_id??null;
  }
  function build(p,id,label,files){
    return write(()=>{
      const saved=open(p,id);
      check(!built(p,id),'This landscape version has a build. Reopen the saved version.',409);
      const notes=`Landscape · v${saved.version}. Walk, swim or fly to three stops. Change lenses to frame a shot.`;
      const revision=insertRevision(p,{label,destination:'browser',notes},null,null,files);
      db.prepare('INSERT INTO landscape_build VALUES(?,?)').run(id,revision);
      return revision;
    });
  }
  return {open,save,history,view,original,built,build};
}
