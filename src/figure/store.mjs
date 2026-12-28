import {StudioError} from '../studio-fields.mjs';
import {defaultFigure,fromPortrait,readFigure} from './recipe.mjs';

export const figureSchema=`
  CREATE TABLE IF NOT EXISTS figure_take(
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    performance TEXT NOT NULL, version INTEGER NOT NULL, previous TEXT REFERENCES figure_take(id),
    design TEXT REFERENCES character_design(id), workflow TEXT REFERENCES crew_workflow(id),
    name TEXT NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)), created_at TEXT NOT NULL,
    UNIQUE(performance,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS figures_by_project ON figure_take(project_id);
  CREATE INDEX IF NOT EXISTS figures_by_workflow ON figure_take(workflow);
  PRAGMA user_version=185;
`;

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(value);
const head='id,performance,version,previous,design,workflow,name,created_at';
function check(ok,message='Check the performance and project.',status=400){
  if(!ok)throw new StudioError(message,status);
}
export function actorStudio(db,write,project,workflows){
  function page(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT rowid AS seq,${head} FROM figure_take
      WHERE project_id=? AND rowid<? ORDER BY rowid DESC LIMIT 21`).all(p,before??Number.MAX_SAFE_INTEGER);
    return {rows:rows.slice(0,20),before:rows.length>20?rows[19].seq:null};
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare(`SELECT ${head},settings FROM figure_take WHERE project_id=? AND id=?`).get(p,id);
    check(row,'Choose a performance in this project.',404);
    const {settings,...info}=row;
    const latest=db.prepare(`SELECT id FROM figure_take WHERE project_id=? AND performance=?
      ORDER BY version DESC LIMIT 1`).get(p,row.performance);
    return {...info,data:readFigure(JSON.parse(settings)),latest:latest.id};
  }
  function origin(p,design,workflow){
    let portrait=null,crew=null;
    if(design!==null){
      check(uuid(design));
      const row=db.prepare(`SELECT character_id,card_version,settings FROM character_design
        WHERE project_id=? AND id=?`).get(p,design);
      check(row,'Choose a character design in this project.',404);
      portrait={id:design,card:row.character_id,version:row.card_version,data:fromPortrait(JSON.parse(row.settings))};
    }
    if(workflow!==null){
      const {plan}=workflows.open(p,workflow);
      check(['animate','wardrobe','characters','model','portrait'].includes(plan.key)||
        plan.key==='solo'&&['animator','character-modeler','rigging-specialist','fashion-and-costume-designer'].includes(plan.jobs[0][0]));
      crew={id:workflow,title:plan.title};
    }
    return {portrait,crew};
  }
  function save(p,body){
    check(body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===5&&
      uuid(body.id)&&(body.previous===null||uuid(body.previous)));
    const {id,previous,design,workflow}=body;
    let data;
    try{data=readFigure(body.data);}catch(error){throw new StudioError(error.message);}
    const settings=JSON.stringify(data);
    return write(()=>{
      project(p);
      origin(p,design,workflow);
      const existing=db.prepare('SELECT * FROM figure_take WHERE id=?').get(id);
      if(existing){
        check(existing.project_id===p&&existing.previous===previous&&existing.workflow===workflow&&
          existing.design===design&&existing.settings===settings,'This save was already used. Make a separate take.',409);
        return open(p,id);
      }
      const prior=previous===null?null:open(p,previous);
      if(prior){
        check(prior.design===design&&prior.workflow===workflow);
        check(prior.latest===previous,'Someone saved a newer version. Save a separate take to keep both.',409);
      }
      db.prepare('INSERT INTO figure_take VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,prior?.performance??id,(prior?.version??0)+1,previous,design,workflow,data.name,settings,new Date().toISOString());
      return open(p,id);
    });
  }
  function view(p,id,design,workflow){
    const saved=id?open(p,id):null;
    const {portrait,crew}=origin(p,saved?saved.design:design,saved?saved.workflow:workflow);
    return {saved,portrait,crew,history:page(p),initial:saved?.data??portrait?.data??defaultFigure};
  }
  return {page,save,open,view};
}
