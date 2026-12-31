import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {references} from './reference-lines.mjs';
import {paletteContract,flatLook} from './palette-roles.mjs';
import {proposals,validSelection,verifyChoices} from '../figure/proposals.mjs';
import {menuHints} from '../workspace/menu-hints.mjs';
import {choiceFields} from '../workspace/decisions.mjs';
import {readLook} from './profiles.mjs';

export const lookSchema=`
  CREATE TABLE IF NOT EXISTS project_look (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, source_id TEXT REFERENCES project_look(id),
    definition TEXT NOT NULL CHECK(json_valid(definition)), created_at TEXT NOT NULL,
    UNIQUE(project_id,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS project_look_choice (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    look_id TEXT REFERENCES project_look(id), created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS look_choices ON project_look_choice(project_id);
  PRAGMA user_version = 172;
`;

export const lookAssignmentSchema=`
  CREATE TABLE IF NOT EXISTS project_look_assignment(
    look_id TEXT PRIMARY KEY REFERENCES project_look(id),
    workflow TEXT NOT NULL REFERENCES crew_workflow(id),
    credits TEXT NOT NULL CHECK(json_valid(credits))
  ) STRICT;
  PRAGMA user_version = 206;
`;

function check(ok,message='Check the visual direction.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function fields(value,names){
  check(value && typeof value==='object' && !Array.isArray(value) &&
    names.length===Object.keys(value).length && names.every(k=>Object.hasOwn(value,k)));
}
export function projectLooks(db,write,project,workflows){
  function open(p,id){
    check(typeof id==='string');
    const row=db.prepare('SELECT * FROM project_look WHERE project_id=? AND id=?').get(p,id);
    check(row,'This look is not part of this project.',404);
    return {id,version:row.version,source:row.source_id,created:row.created_at,look:JSON.parse(row.definition)};
  }
  // Source links belong on the private look desk. Keep the projection used
  // by prompts, renderers, offline games and project summaries unchanged.
  function inspect(p,id){
    const record=open(p,id);
    const source=db.prepare('SELECT workflow,credits FROM project_look_assignment WHERE look_id=?').get(id);
    if(source)record.team={workflow:source.workflow,credits:JSON.parse(source.credits)};
    return record;
  }
  function crew(p,id){
    check(typeof id==='string'&&id.length===36);
    const {plan}=workflows.open(p,id);
    check(plan.key==='lookdev','Choose a Build a project look workflow.');
    const {threads}=workflows.details(p,id);
    const runs=proposals(threads,paletteContract,menuHints(plan.brief,choiceFields(plan)));
    const {readings}=references(plan.brief);
    return {id,runs,...(readings&&{readings})};
  }
  function assignment(p,source,offer,look){
    fields(offer,['workflow','sources']);
    validSelection(offer.sources,13);
    check(offer.sources.length,'Choose at least one matching look setting.');
    const prior=source?inspect(p,source.id).team:null;
    const {runs}=crew(p,offer.workflow);
    const credits=verifyChoices(runs,prior?.credits??[],offer.sources,flatLook(look));
    // An inherited contribution can retain its original attribution after a
    // later round falls off the recent list. It has to match the new value.
    const added=new Set(runs.flatMap(r=>r.people.flatMap(w=>w.settings.map(item=>item.token))));
    const workflow=credits.some(item=>added.has(item.token))?offer.workflow:prior?.workflow;
    check(workflow,'Reopen the source workflow and choose settings.');
    return {workflow,credits};
  }
  function decision(p){
    return db.prepare('SELECT id,look_id FROM project_look_choice WHERE project_id=? ORDER BY rowid DESC LIMIT 1').get(p);
  }
  function current(p){
    const id=decision(p)?.look_id;
    return id?open(p,id):null;
  }
  function shotLook(record){
    if(!record)return null;
    const {id,version,look:{palette,grade,name}}=record;
    return {id,version,name,palette,grade};
  }
  function page(p,before=null,colors=false){
    check(before===null || Number.isSafeInteger(before) && before>0);
    const projection=colors?'definition':"json_extract(definition,'$.name') AS name";
    const rows=db.prepare(`SELECT id,version,${projection}
      FROM project_look WHERE project_id=? AND version<? ORDER BY version DESC LIMIT 25`)
      .all(p,before??Number.MAX_SAFE_INTEGER);
    const last=rows.at(-1)?.version;
    const next=last>1?last:null;
    if(!colors)return {rows,before:next};
    return {before:next,active:shotLook(current(p)),
      rows:rows.map(r=>shotLook({...r,look:JSON.parse(r.definition)}))};
  }
  function save(p,body){
    return write(()=>{
      project(p);
      const create=body?.action==='save'||body?.action==='adopt';
      const withTeam=create&&Object.hasOwn(body,'team');
      fields(body,create?['action','base','source','look',...(withTeam?['team']:[])]:['action','base','source']);
      check(create || body.action==='choose');
      const use=body.action!=='save';
      check(body.base===(decision(p)?.id??null),'Another device changed the project look. Save your recipe locally and reopen the latest choice.',409);
      const source=body.source===null?null:open(p,body.source);
      let selected=source;
      if(create){
        const look=readLook(body.look,check);
        const team=withTeam?assignment(p,source,body.team,look):null;
        const version=db.prepare('SELECT COALESCE(MAX(version),0)+1 AS n FROM project_look WHERE project_id=?').get(p).n;
        const id=randomUUID();
        db.prepare('INSERT INTO project_look VALUES (?,?,?,?,?,?)')
          .run(id,p,version,body.source,JSON.stringify(look),new Date().toISOString());
        if(team)db.prepare('INSERT INTO project_look_assignment VALUES (?,?,?)')
          .run(id,team.workflow,JSON.stringify(team.credits));
        selected=open(p,id);
      }
      if(use){
        db.prepare('INSERT INTO project_look_choice VALUES (?,?,?,?)')
          .run(randomUUID(),p,selected?.id??null,new Date().toISOString());
      }
      return {selected:selected?inspect(p,selected.id):null,active:current(p),base:decision(p)?.id??null,history:page(p)};
    });
  }
  return {current,open,save,page,inspect,crew,
    colors:(p,before)=>page(p,before,true),
    color:(p,id)=>shotLook(open(p,id)),
    view(p,id){
      project(p);
      const active=current(p);
      return {active,selected:id||active?inspect(p,id??active.id):null,base:decision(p)?.id??null,history:page(p)};
    }};
}
