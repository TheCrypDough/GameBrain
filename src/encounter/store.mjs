import {rehearsal,performanceNotes} from '../figure/performance-notes.mjs';
import {StudioError} from '../studio-fields.mjs';
import {proposals,validSelection,verifyChoices} from '../figure/proposals.mjs';
import {encounterForms,encounterShapes,encounterSetting} from './roles.mjs';
import {readEncounter,initial} from './rules.mjs';

export const encounterSchema=`
  CREATE TABLE IF NOT EXISTS encounter_take(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    battle TEXT NOT NULL, version INTEGER NOT NULL, previous TEXT REFERENCES encounter_take(id),
    copied TEXT REFERENCES encounter_take(id), workflow TEXT REFERENCES crew_workflow(id),
    actor TEXT REFERENCES figure_take(id), settings TEXT NOT NULL CHECK(json_valid(settings)),
    credits TEXT NOT NULL CHECK(json_valid(credits)), created_at TEXT NOT NULL,
    UNIQUE(battle,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS encounter_project ON encounter_take(project_id);
  CREATE INDEX IF NOT EXISTS encounter_workflow ON encounter_take(workflow);
  CREATE TABLE IF NOT EXISTS encounter_build(
    take TEXT PRIMARY KEY REFERENCES encounter_take(id),
    revision_id TEXT UNIQUE NOT NULL REFERENCES revision(id)
  ) STRICT;
  PRAGMA user_version=188;
`;

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
function check(ok,message='Check the selected encounter.',status=400){
  if(!ok)throw new StudioError(message,status);
}
const brief="id,version,actor,workflow,settings->>'$.title' AS title,created_at";
const contract={forms:encounterForms,shapes:encounterShapes,setting:encounterSetting};

export function encounterStudio(db,write,project,workflows,actors,insertRevision){
  function recent(p,workflow){
    return db.prepare(`SELECT ${brief} FROM encounter_take WHERE project_id=? AND workflow=? ORDER BY rowid DESC LIMIT 6`)
      .all(p,workflow);
  }
  function page(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const items=db.prepare(`SELECT rowid AS seq,${brief} FROM encounter_take WHERE project_id=? AND rowid<?
      ORDER BY rowid DESC LIMIT 16`).all(p,before??Number.MAX_SAFE_INTEGER);
    return {rows:items.slice(0,15),before:items.length>15?items[14].seq:null};
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare('SELECT * FROM encounter_take WHERE project_id=? AND id=?').get(p,id);
    check(row,'Choose an encounter from this project.',404);
    const {settings,credits,...record}=row;
    const {id:latest}=db.prepare('SELECT id FROM encounter_take WHERE project_id=? AND battle=? ORDER BY version DESC LIMIT 1')
      .get(p,row.battle);
    return {...record,latest,credits:JSON.parse(credits),data:readEncounter(JSON.parse(settings))};
  }
  function source(p,workflow){
    if(workflow===null)return null;
    check(uuid(workflow));
    const {plan}=workflows.open(p,workflow);
    if(rehearsal(plan)==='creaturemotion')return {id:workflow,title:plan.title,runs:[],rehearsal:true,
      notes:performanceNotes(workflows.details(p,workflow).threads)};
    check(plan.key==='combat','Start from a combat encounter workflow.');
    return {id:workflow,title:plan.title,runs:proposals(workflows.details(p,workflow).threads,contract)};
  }
  function save(p,payload){
    check(payload&&typeof payload==='object'&&!Array.isArray(payload)&&Object.keys(payload).length===7);
    const {id,previous,copied,workflow,actor,data,sources}=payload;
    check(uuid(id)&&(previous===null||uuid(previous))&&(copied===null||previous===null&&uuid(copied))&&
      (workflow===null||uuid(workflow))&&(actor===null||uuid(actor)));
    // Nine encounter settings plus the optional guard cue.
    validSelection(sources,10);
    let settings;
    try{settings=JSON.stringify(readEncounter(data));}catch(error){throw new StudioError(error.message);}
    return write(()=>{
      project(p);
      if(actor)actors.open(p,actor);
      const same=db.prepare('SELECT * FROM encounter_take WHERE id=?').get(id);
      if(same){
        check(same.project_id===p&&same.settings===settings&&same.previous===previous&&same.copied===copied&&
          same.actor===actor&&same.workflow===workflow&&
          JSON.stringify(JSON.parse(same.credits).map(v=>v.token))===JSON.stringify(sources),'This save was used already.',409);
        return open(p,id);
      }
      const parent=previous||copied?open(p,previous||copied):null;
      if(parent)check(parent.workflow===workflow);
      if(previous)check(parent.latest===previous,'A new version exists. Save as new to keep both.',409);
      const crew=source(p,workflow);
      const chosen=verifyChoices(crew?.runs??[],parent?.credits??[],sources,data);
      db.prepare('INSERT INTO encounter_take VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,previous?parent.battle:id,previous?parent.version+1:1,previous,copied,workflow,actor,
          settings,JSON.stringify(chosen),new Date().toISOString());
      return open(p,id);
    });
  }
  function view(p,id,actorId,workflow){
    const saved=id?open(p,id):null;
    const crew=source(p,saved?saved.workflow:workflow);
    const actor=saved?saved.actor:actorId;
    const models=actors.page(p).rows.map(item=>item.id);
    if(actor&&!models.includes(actor))models.unshift(actor);
    const cast=models.map(key=>{
      const {data,name,version}=actors.open(p,key);
      return {id:key,name,version,data};
    });
    return {saved,crew,cast,actor,data:saved?.data??initial,history:page(p)};
  }
  function built(p,id){
    return db.prepare(`SELECT b.revision_id FROM encounter_build b JOIN encounter_take t ON t.id=b.take
      JOIN revision r ON r.id=b.revision_id WHERE t.project_id=? AND r.project_id=t.project_id AND b.take=?`)
      .get(p,id)?.revision_id??null;
  }
  function build(p,id,label,files){
    return write(()=>{
      const saved=open(p,id);
      check(!built(p,id),'This version has a build. Reopen it from the encounter.',409);
      const notes=`Encounter Studio · ${saved.data.creature} · v${saved.version}. Test the first warning, each counter and a replay.`;
      const revision=insertRevision(p,{label,destination:'browser',notes},null,null,files);
      db.prepare('INSERT INTO encounter_build VALUES(?,?)').run(id,revision);
      return revision;
    });
  }
  function original(p,revision){
    return !!db.prepare(`SELECT 1 FROM encounter_build b JOIN encounter_take t ON t.id=b.take
      JOIN revision r ON r.id=b.revision_id WHERE t.project_id=? AND r.project_id=t.project_id AND b.revision_id=?`).get(p,revision);
  }
  return {recent,page,open,save,view,built,build,original};
}
