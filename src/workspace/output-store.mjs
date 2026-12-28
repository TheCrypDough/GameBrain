import {randomUUID,createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {editionFor,proposals,validateCopy,boardShots} from './workbench.mjs';

export const workSchema=`
  CREATE TABLE IF NOT EXISTS workflow_output(
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    workflow TEXT NOT NULL REFERENCES crew_workflow(id),
    request TEXT NOT NULL, fingerprint TEXT NOT NULL,
    kind TEXT NOT NULL, entity TEXT NOT NULL, version INTEGER NOT NULL,
    title TEXT NOT NULL, snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
    created_at TEXT NOT NULL,
    UNIQUE(project_id,request)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS work_by_plan ON workflow_output(workflow);
  PRAGMA user_version=174;
`;

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
function check(ok){
  if(!ok)throw new StudioError('Review the selected workflow and fields.');
}
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const columns='id,workflow,kind,entity,version,title,created_at';

export function credits(edition,details,picks,fields){
  const rows=proposals(edition,details.threads).flatMap(t=>t.rows.flatMap(r=>
    [{...r,mission:t.mission},...(r.exact?[r.exact]:[])]));
  const list={};
  for(const [key,id] of Object.entries(picks)){
    // One verdict can cover distinct drafts with the same owner. Each
    // alternative combines its change with that draft's untouched fields.
    const role=rows.find(row=>row.id===id&&Object.hasOwn(row.values,key)&&row.values[key]===fields[key]);
    if(!role){
      throw new StudioError('This proposal changed or is no longer visible. Keep your edits and remove the links to the drafts.',409);
    }
    list[key]={id,mission:role.mission,name:role.fixed?.includes(key)?'Creator with '+role.specialist:role.specialist};
  }
  return list;
}

// Only the creator's submitted values reach production. Each destination
// and the corresponding review copy commit in the same transaction.
export function workflowOutputs(db,write,{project,workflows,storyboards,manuscript,npcCards,gameDesign}){
  function context(p,workflow){
    const entry=workflows.open(p,workflow);
    const edition=editionFor(project(p),entry);
    if(!edition)throw new StudioError('Choose an available editor for this workflow.',404);
    return {kind:entry.plan.key,edition};
  }
  function start(p,details){
    const {kind,edition}=context(p,details.entry.id);
    const previous=kind==='design'?gameDesign.latest(p):null;
    return {kind,edition,source:proposals(edition,details.threads),previous:previous?.version??0,
      initial:previous?.design??{}};
  }
  function insert(p,kind,copy,previous){
    const id=randomUUID();
    if(kind==='design'){
      if((gameDesign.latest(p)?.version??0)!==previous){
        throw new StudioError('Game design changed. Keep this draft open and compare it to the current version.',409);
      }
      const lenses=Object.fromEntries(copy.lenses.map(k=>['lens-'+k,'yes']));
      const version=gameDesign.save(p,{...copy,...lenses,previous:String(previous)});
      return {entity:p,version,title:'Game design'};
    }
    check(previous===0);
    if(kind==='board'){
      storyboards.fromPassage(p,id,{...copy,shots:boardShots(copy)});
    }else if(kind==='fiction'){
      manuscript.save(p,{id,title:copy.title,parent:null,body:copy.body});
    }else if(kind==='characters'){
      const key='npc-'+id.slice(0,18);
      npcCards.save(p,{...copy,id:key,version:'0'});
      return {entity:key,version:1,title:copy.name};
    }else throw new StudioError('Choose a production editor.');
    return {entity:id,version:1,title:copy.title};
  }
  function save(p,workflow,body){
    return write(()=>{
      const {kind,edition}=context(p,workflow);
      check(object(body)&&Object.keys(body).length===4);
      const {fields,request,previous,sources}=body;
      check(uuid(request)&&Number.isSafeInteger(previous)&&previous>=0&&object(sources));
      const copy=validateCopy(edition,fields);
      check(Object.keys(sources).every(k=>Object.hasOwn(copy,k)&&uuid(sources[k])));
      const picks=Object.fromEntries(Object.keys(copy).filter(k=>Object.hasOwn(sources,k)).map(k=>[k,sources[k]]));
      const digest=createHash('sha256').update(JSON.stringify([workflow,kind,copy,previous,picks])).digest('hex');
      const old=db.prepare('SELECT id,fingerprint FROM workflow_output WHERE project_id=? AND request=?').get(p,request);
      if(old){
        if(old.fingerprint!==digest)throw new StudioError('This form was already saved with different values. Start a new copy.',409);
        return old.id;
      }
      const links=credits(edition,workflows.details(p,workflow),picks,copy);
      const {entity,version,title}=insert(p,kind,copy,previous);
      const id=randomUUID(),snapshot=JSON.stringify({fields:copy,links});
      db.prepare('INSERT INTO workflow_output VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,workflow,request,digest,kind,entity,version,title,snapshot,new Date().toISOString());
      return id;
    });
  }
  function history(p,workflow,before=null){
    workflows.open(p,workflow);
    let cut=null;
    if(before!==null){
      check(uuid(before));
      cut=db.prepare('SELECT rowid AS n FROM workflow_output WHERE project_id=? AND workflow=? AND id=?').get(p,workflow,before);
      check(cut);
    }
    const rows=db.prepare(`SELECT ${columns} FROM workflow_output WHERE project_id=? AND workflow=?
      AND (? IS NULL OR rowid<?) ORDER BY rowid DESC LIMIT 13`).all(p,workflow,cut?.n??null,cut?.n??null);
    return {items:rows.slice(0,12),before:rows.length>12?rows[11].id:null};
  }
  function open(p,workflow,id){
    const {edition}=context(p,workflow);
    check(uuid(id));
    const row=db.prepare(`SELECT ${columns},snapshot FROM workflow_output WHERE project_id=? AND workflow=? AND id=?`)
      .get(p,workflow,id);
    if(!row)throw new StudioError('Choose an output from this workflow.',404);
    const {snapshot,...record}=row;
    return {...record,...JSON.parse(snapshot),edition};
  }
  return {save,start,history,open};
}
