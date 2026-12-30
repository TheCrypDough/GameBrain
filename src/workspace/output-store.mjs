import {lineupWriter} from './lineup-transaction.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {checkTrailer,trailerCopy} from './trailer-cards.mjs';
import {sheetEdition,checkSheet,planSheet} from './sheet.mjs';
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
  const latest=db.prepare(`SELECT id,version,snapshot FROM workflow_output
    WHERE workflow=? AND project_id=? AND kind=? ORDER BY rowid DESC LIMIT 1`);
  function shelf(p,before=null){
    project(p);
    let cursor=Number.MAX_SAFE_INTEGER;
    if(before!==null){
      check(uuid(before));
      const row=db.prepare("SELECT rowid AS n FROM workflow_output WHERE project_id=? AND kind='sheet' AND id=?")
        .get(p,before);
      check(row);cursor=row.n;
    }
    const rows=db.prepare(`SELECT id,workflow,title,version,created_at FROM workflow_output o
      WHERE project_id=? AND kind='sheet' AND rowid<? AND NOT EXISTS (
        SELECT 1 FROM workflow_output other WHERE other.workflow=o.workflow AND other.kind='sheet' AND other.rowid>o.rowid
      ) ORDER BY rowid DESC LIMIT 21`).all(p,cursor);
    return {items:rows.slice(0,20),before:rows.length>20?rows[19].id:null};
  }
  function context(p,workflow,sheet=false){
    const entry=workflows.open(p,workflow);
    if(sheet)return {kind:'sheet',edition:sheetEdition(entry)};
    const edition=editionFor(project(p),entry);
    if(!edition)throw new StudioError('Choose an available editor for this workflow.',404);
    return {kind:entry.plan.key,edition};
  }
  function start(p,details,sheet=false){
    const {kind,edition}=context(p,details.entry.id,sheet);
    if(sheet||kind==='trailer'){
      const prior=latest.get(details.entry.id,p,kind);
      const {fields={},links={},sheet:record}=prior?JSON.parse(prior.snapshot):{};
      if(record&&JSON.stringify(record.sections)!==JSON.stringify(planSheet(edition,fields).sections))
        throw new StudioError('The form changed. Read the saved version and start a fresh workflow.',409);
      return {kind,edition,source:proposals(edition,details.threads),previous:prior?.version??0,
        prior:prior?.id,initial:fields,links};
    }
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
  function save(p,workflow,body,sheet=false,transaction){
    return lineupWriter(db,write,transaction)(()=>{
      const {kind,edition}=context(p,workflow,sheet);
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
      const details=workflows.details(p,workflow);
      const carried={};
      const versioned=sheet||kind==='trailer';
      if(versioned){
        if(sheet)checkSheet(edition,copy);
        else checkTrailer(copy);
        const prior=latest.get(workflow,p,kind);
        if((prior?.version??0)!==previous)
          throw new StudioError((sheet?'This sheet':'This set of cards')+' changed. Keep your edits and reopen the latest version to compare.',409);
        if(prior){
          const saved=JSON.parse(prior.snapshot);
          if(sheet)check(JSON.stringify(saved.sheet.sections)===JSON.stringify(planSheet(edition,copy).sections));
          for(const [key,link] of Object.entries(saved.links)){
            if(picks[key]===link.id&&copy[key]===saved.fields[key]){
              carried[key]=link;
              delete picks[key];
            }
          }
        }
      }
      const links={...carried,...credits(edition,details,picks,copy)};
      const {entity,version,title}=versioned?{entity:workflow,version:previous+1,title:copy.title}:insert(p,kind,copy,previous);
      const id=randomUUID(),snapshot=JSON.stringify({fields:copy,links,...(sheet&&{sheet:planSheet(edition,copy)})});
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
    check(uuid(id));
    const row=db.prepare(`SELECT ${columns},snapshot FROM workflow_output WHERE project_id=? AND workflow=? AND id=?`)
      .get(p,workflow,id);
    if(!row)throw new StudioError('Choose an output from this workflow.',404);
    const {snapshot,...record}=row;
    if(record.kind==='sheet'){
      const previous=record.version>1&&db.prepare(`SELECT id,snapshot FROM workflow_output WHERE workflow=? AND project_id=?
        AND kind='sheet' AND version=?`).get(workflow,p,record.version-1);
      return {...record,...JSON.parse(snapshot),latest:latest.get(workflow,p,record.kind).id,
        previous:previous?{id:previous.id,...JSON.parse(previous.snapshot)}:null};
    }
    return {...record,...JSON.parse(snapshot),edition:context(p,workflow).edition};
  }
  // A direct link can pin an older version outside the recent list. Expose only
  // the production fields to the video form. Working notes stay at the desk.
  function trailerChoices(p,requested=null){
    project(p);
    const query=`SELECT id,workflow,version,created_at,snapshot FROM workflow_output
      WHERE project_id=? AND kind='trailer'`;
    const rows=db.prepare(query+' ORDER BY rowid DESC LIMIT 12').all(p);
    if(requested!==null){
      const item=uuid(requested)&&db.prepare(query+' AND id=?').get(p,requested);
      if(!item)throw new StudioError('Choose saved trailer cards from this project.',404);
      const i=rows.findIndex(row=>row.id===requested);
      if(i>=0)rows.splice(i,1);
      rows.unshift(item);
    }
    return {selected:requested!==null,rows:rows.map(({snapshot,...record})=>
      ({...record,...trailerCopy(JSON.parse(snapshot).fields)}))};
  }
  // A saved character is immutable. Its live NPC card may have changed.
  // Only the player-facing exchanges go to the stage or the game.
  const speakers=`SELECT id,workflow,created_at,snapshot FROM workflow_output
    WHERE project_id=? AND kind='characters' AND length(trim(snapshot->>'$.fields.choice'))>0
      AND length(trim(snapshot->>'$.fields.return'))>0`;
  function reading({snapshot,...row}){
    const {fields}=JSON.parse(snapshot);
    const words=Object.fromEntries(['name','greeting','choice','fallback','return'].map(key=>
      [key,fields[key].trim().replace(/\s*[\r\n\t]\s*/gu,' ')]));
    return {...row,words};
  }
  function speaker(p,id,match){
    const item=uuid(id)&&db.prepare(speakers+' AND id=?').get(p,id);
    if(!item)throw new StudioError('Choose a saved character with a promise and return from this project.',404);
    const row=reading(item);
    if(match!==undefined&&!Object.entries(row.words).every(([key,value])=>match?.[key]===value))
      throw new StudioError('Only unchanged lines can credit this character. Review your edits.',409);
    return row;
  }
  function castChoices(p,selected){
    const rows=db.prepare(speakers+' ORDER BY rowid DESC LIMIT 12').all(p).map(reading);
    if(!selected)return rows;
    return [speaker(p,selected),...rows.filter(row=>row.id!==selected)];
  }
  return {save,start,history,open,shelf,trailerChoices,speaker,castChoices};
}
