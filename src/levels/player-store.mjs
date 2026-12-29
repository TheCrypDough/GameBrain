import {choiceFields} from '../workspace/decisions.mjs';
import {menuHints} from '../workspace/menu-hints.mjs';
import {positivePitch} from '../workspace/screen.mjs';
import {randomUUID} from 'node:crypto';
import {lineupWriter} from '../workspace/lineup-transaction.mjs';
import {StudioError} from '../studio-fields.mjs';
import {projectCels} from '../cels/store.mjs';
import {proposals,validSelection,verifyChoices} from '../figure/proposals.mjs';
import {playerForms,playerShapes,playerSetting,readStyle,startingStyle} from './player-roles.mjs';
import {drawPlayerActions} from './player-actions.mjs';

// A clear mention can start an editable preview. A lock or an earlier save
// has priority. Never promote a text match to a decision or a crew credit.
export function playerHints(plan){
  const fields=choiceFields(plan).filter(item=>item.options&&Object.hasOwn(startingStyle,item.key));
  const named=menuHints(positivePitch(plan.brief),fields).filter(row=>row.labeled||row.key==='character'||row.key==='palette');
  const hints=[];
  for(const field of fields){
    const locked=plan.locks?.find(row=>row.role===field.role&&row.key===field.key);
    const suggestion=locked??named.find(row=>row.key===field.key);
    if(suggestion)hints.push({key:field.key,role:field.role,label:field.label,value:suggestion.value,fixed:!!locked});
  }
  return hints;
}

export const playerSchema=`
  CREATE TABLE IF NOT EXISTS player_set(
    id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES project(id),
    name TEXT NOT NULL,workflow TEXT REFERENCES crew_workflow(id),parent TEXT REFERENCES player_set(id),
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    credits TEXT NOT NULL CHECK(json_valid(credits)),
    idle TEXT NOT NULL REFERENCES cel_version(id),run TEXT NOT NULL REFERENCES cel_version(id),
    jump TEXT NOT NULL REFERENCES cel_version(id),fall TEXT NOT NULL REFERENCES cel_version(id),
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS player_project ON player_set(project_id);
  PRAGMA user_version=208;
`;

const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
function check(ok,message='Check the player and try again.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function unpack(row){
  const {id,name,workflow,parent,idle,run,jump,fall}=row;
  return {id,name,workflow,parent,actor:{idle,run,jump,fall},data:JSON.parse(row.settings),credits:JSON.parse(row.credits)};
}
export function playerSets(db,write,project,workflows){
  // Use the ordinary Cel Studio writer inside the one group transaction.
  const drawings=projectCels(db,operation=>operation(),project,workflows);
  function open(p,id){
    check(uuid(id));
    const row=db.prepare('SELECT * FROM player_set WHERE project_id=? AND id=?').get(p,id);
    check(row,'Choose a player from this project.',404);
    return unpack(row);
  }
  function choices(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT rowid AS seq,id,name,idle,run,jump,fall FROM player_set WHERE project_id=?
      AND rowid<? ORDER BY rowid DESC LIMIT 13`).all(p,before??Number.MAX_SAFE_INTEGER);
    return {rows:rows.slice(0,12).map(({seq,id,name,idle,run,jump,fall})=>({id,name,seq,actor:{idle,run,jump,fall}})),
      before:rows.length>12?rows[11].seq:null};
  }
  function crew(p,id){
    if(id===null)return null;
    check(uuid(id));
    const {plan}=workflows.open(p,id);
    check(plan.key==='sprites','Choose the team for a playable character.');
    const hints=playerHints(plan);
    return {id,title:plan.title,hints,runs:proposals(workflows.details(p,id).threads,
      {forms:playerForms,shapes:playerShapes,setting:playerSetting},hints)};
  }
  function view(p,id,workflow){
    const saved=id?open(p,id):null;
    const team=crew(p,saved?saved.workflow:workflow);
    const data=saved?.data??{...startingStyle};
    if(!saved)for(const hint of team?.hints??[])data[hint.key]=hint.value;
    return {crew:team,saved,data,history:choices(p)};
  }
  function save(p,body,token){
    check(body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===6);
    const {id,name,workflow,parent,sources}=body;
    check(parent===null||uuid(parent));
    check(uuid(id)&&(workflow===null||uuid(workflow)));
    check(typeof name==='string'&&name.trim()&&name.length<=56&&name.isWellFormed()&&!/\p{Cc}/u.test(name),
      'Give this player a name up to 56 characters long.');
    validSelection(sources,7);
    let data;
    try{data=readStyle(body.data);}catch(error){throw new StudioError(error.message);}
    const settings=JSON.stringify(data);
    return lineupWriter(db,write,token)(()=>{
      project(p);
      const same=db.prepare('SELECT * FROM player_set WHERE id=?').get(id);
      if(same){
        check(same.project_id===p&&same.parent===parent&&same.settings===settings&&same.name===name.trim()&&same.workflow===workflow&&
          JSON.stringify(JSON.parse(same.credits).map(c=>c.token))===JSON.stringify(sources),
          'This save belongs to an earlier set of actions.',409);
        return unpack(same);
      }
      const prior=parent?open(p,parent):null;
      if(prior)check(prior.workflow===workflow,'Keep this player with its original team.');
      const chosen=verifyChoices(crew(p,workflow)?.runs??[],prior?.credits??[],sources,data);
      const clips=drawPlayerActions(data,name.trim());
      const actor={};
      for(const [slot,clip] of Object.entries(clips)){
        actor[slot]=drawings.save(p,{id:randomUUID(),previous:null,workflow:null,clip}).id;
      }
      db.prepare('INSERT INTO player_set VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,name.trim(),workflow,parent,settings,JSON.stringify(chosen),actor.idle,actor.run,actor.jump,actor.fall,new Date().toISOString());
      return open(p,id);
    });
  }
  return {open,choices,view,save};
}
