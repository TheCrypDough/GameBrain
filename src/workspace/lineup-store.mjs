import {lineupWriter} from './lineup-transaction.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError,required} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {workflows} from './workflows.mjs';
import {briefLimit} from './suggest.mjs';
import {labels,stepLimit} from './paths.mjs';
import {directionLimit,stepBrief} from './step-brief.mjs';
import {validResponses} from './order-file.mjs';

export const responseSchema=`
  CREATE TABLE IF NOT EXISTS lineup_response (
    lineup TEXT NOT NULL REFERENCES crew_lineup(id),position INTEGER NOT NULL CHECK(position>0),
    response TEXT NOT NULL CHECK(response IN ('make','choice')),PRIMARY KEY(lineup,position)
  ) STRICT;
  PRAGMA user_version=232;
`;

export const directionSchema=`
  CREATE TABLE IF NOT EXISTS lineup_direction (
    lineup TEXT NOT NULL REFERENCES crew_lineup(id),position INTEGER NOT NULL CHECK(position>0),
    instruction TEXT NOT NULL,PRIMARY KEY(lineup,position)
  ) STRICT;
  PRAGMA user_version=229;
`;

export const lineupSchema=`
  CREATE TABLE IF NOT EXISTS crew_lineup (
    id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL,request TEXT NOT NULL,
    piece TEXT REFERENCES production_output(id),
    title TEXT NOT NULL,brief TEXT NOT NULL,kind TEXT NOT NULL,
    steps TEXT NOT NULL CHECK(json_valid(steps)),created_at TEXT NOT NULL,
    UNIQUE(project_id,version),UNIQUE(project_id,request)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS lineup_step (
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),
    lineup TEXT NOT NULL REFERENCES crew_lineup(id),
    position INTEGER NOT NULL, prior TEXT REFERENCES lineup_step(workflow)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS lineup_positions ON lineup_step(lineup,position);
  CREATE INDEX IF NOT EXISTS lineup_pieces ON crew_lineup(project_id,piece,version);
  PRAGMA user_version = 183;
`;

const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v);
function check(valid,message='Check the team lineup.',code=400){
  if(!valid)throw new StudioError(message,code);
}
function fields(item,...keys){
  check(item&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).length===keys.length&&
    keys.every(k=>Object.hasOwn(item,k)));
}
function clean(value,label,limit){
  const v=required(value,label,limit);
  check(v.isWellFormed()&&!/[\p{Cc}]/u.test(v.replace(/[\r\n\t]/gu,'')));
  return v.replace(/\r\n?/gu,'\n');
}

export function crewLineups(db,write,project){
  const one=db.prepare('SELECT * FROM crew_lineup WHERE project_id=? AND id=?');
  const responsesFor=id=>new Map(db.prepare('SELECT position,response FROM lineup_response WHERE lineup=? ORDER BY position')
    .all(id).map(row=>[row.position,row.response]));
  const directionsFor=id=>new Map(db.prepare('SELECT position,instruction FROM lineup_direction WHERE lineup=? ORDER BY position')
    .all(id).map(row=>[row.position,row.instruction]));
  const pieceInfo=db.prepare(`SELECT p.id AS plan,o.spec FROM production_output o
    JOIN production_plan p ON p.id=o.plan_id WHERE p.project_id=? AND o.id=?`);
  const last=db.prepare('SELECT workflow FROM lineup_step WHERE lineup=? AND position=? ORDER BY rowid DESC LIMIT 1');
  const attached=db.prepare(`SELECT s.lineup AS id,s.position,s.prior AS base FROM lineup_step s
    JOIN crew_lineup l ON l.id=s.lineup WHERE l.project_id=? AND s.workflow=?`);

  function head(p,id){
    check(uuid(id));
    const row=one.get(p,id);
    check(row,'Open a lineup from this project.',404);
    return row;
  }
  function save(p,body,transaction){
    return lineupWriter(db,write,transaction)(()=>{
      project(p);
      const directed=Object.hasOwn(body??{},'directions');
      const typed=Object.hasOwn(body??{},'responses');
      fields(body,'request','piece','title','brief','kind','steps',...(directed?['directions']:[]),...(typed?['responses']:[]));
      const {request,piece,kind,steps}=body;
      check(uuid(request)&&typeof kind==='string'&&Object.hasOwn(labels,kind));
      if(piece!==null)check(uuid(piece)&&pieceInfo.get(p,piece),'Choose a piece from this project.',404);
      const title=clean(body.title,'Lineup title',100),brief=clean(body.brief,'Request',briefLimit);
      check(Array.isArray(steps)&&steps.length>=1&&steps.length<=stepLimit&&steps.every(k=>
        typeof k==='string'&&(k.startsWith('@')?!!findSpecialist(k.slice(1)):workflows.has(k))),
        'Choose 1 to '+stepLimit+' workflows or individual assignments.');
      if(typed)check(validResponses(steps,body.responses),'Choose a response for each individual assignment only.');
      const responses=new Map();
      if(typed)body.responses.forEach((response,i)=>{if(response)responses.set(i+1,response);});
      const directions=new Map();
      if(directed){
        check(Array.isArray(body.directions)&&body.directions.length===steps.length,
          'Match each direction to its step.');
        for(const [index,text] of body.directions.entries()){
          if(text==='')continue;
          const value=clean(text,'Direction for step '+(index+1),directionLimit);
          check(stepBrief(brief,value).length<=briefLimit,
            'Shorten the brief or direction for step '+(index+1)+' to fit the request.');
          directions.set(index+1,value);
        }
      }
      const encoded=JSON.stringify(steps);
      const prior=db.prepare('SELECT * FROM crew_lineup WHERE project_id=? AND request=?').get(p,request);
      if(prior){
        check(prior.piece===piece&&prior.title===title&&prior.brief===brief&&prior.kind===kind&&prior.steps===encoded&&
          JSON.stringify([...responsesFor(prior.id)])===JSON.stringify([...responses])&&
          JSON.stringify([...directionsFor(prior.id)])===JSON.stringify([...directions]),
          'This save already belongs to another lineup. Reopen your saved work.',409);
        return prior.id;
      }
      const id=randomUUID();
      const version=db.prepare('SELECT coalesce(max(version),0)+1 AS v FROM crew_lineup WHERE project_id=?').get(p).v;
      db.prepare('INSERT INTO crew_lineup VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,version,request,piece,title,brief,kind,encoded,new Date().toISOString());
      if(responses.size){
        const put=db.prepare('INSERT INTO lineup_response VALUES(?,?,?)');
        for(const [position,response] of responses)put.run(id,position,response);
      }
      if(directions.size){
        const put=db.prepare('INSERT INTO lineup_direction VALUES(?,?,?)');
        for(const [position,instruction] of directions)put.run(id,position,instruction);
      }
      return id;
    });
  }
  function history(p,before=null,piece=null){
    project(p);
    check(before===null||Number.isSafeInteger(before)&&before>0);
    if(piece!==null)check(uuid(piece)&&pieceInfo.get(p,piece),'Choose a piece from this project.',404);
    const items=db.prepare(`SELECT id,version,title,kind,json_array_length(steps) AS count
      FROM crew_lineup WHERE project_id=? AND version<? AND (? IS NULL OR piece=?) ORDER BY version DESC LIMIT 11`)
      .all(p,before??Number.MAX_SAFE_INTEGER,piece,piece);
    return {items:items.slice(0,10),before:items.length>10?items[9].version:null};
  }
  function open(p,id){
    const {version,title,brief,kind,piece,steps}=head(p,id);
    const instructions=directionsFor(id),responses=responsesFor(id);
    const source=piece&&pieceInfo.get(p,piece);
    const current=db.prepare(`SELECT s.workflow AS id,w.version,w.definition,
      (SELECT state FROM workflow_decision WHERE workflow=s.workflow ORDER BY rowid DESC LIMIT 1) AS decision,
      (SELECT d.mission_id FROM creative_discussion d WHERE project_id=? AND
        (d.subject='workflow.'||s.workflow OR d.subject GLOB 'workflow.'||s.workflow||'.J[1-6]')
        AND d.mission_id IS NOT NULL ORDER BY d.rowid DESC LIMIT 1) AS mission
      FROM lineup_step s JOIN crew_workflow w ON w.id=s.workflow
      WHERE s.lineup=? AND s.position=? AND w.project_id=? ORDER BY s.rowid DESC LIMIT 1`);
    const rows=JSON.parse(steps).map((key,i)=>{
      const position=i+1,record=current.get(p,id,position,p);
      const direction=instructions.get(position);
      const response=responses.get(position);
      const row={position,key,...(direction&&{direction}),...(response&&{response})};
      if(!record)return row;
      const {definition,...work}=record;
      const {lead,jobs,title,goal,test}=JSON.parse(definition);
      return {...row,work:{...work,lead,jobs,title,goal,test}};
    });
    return {id,version,title,brief,kind,piece,source:source&&{plan:source.plan,name:JSON.parse(source.spec).name},rows};
  }
  function locate(p,workflow){
    const ref=attached.get(p,workflow);
    return ref?{lineup:open(p,ref.id),position:ref.position}:null;
  }
  // Called inside the workflow save transaction. A new task is a new
  // version of this slot. Protecting words and wiring contributors carry
  // the same slot forward. Unrelated copies and branches stay independent.
  function link(p,body,work,retry){
    const previous=attached.get(p,work.id);
    const derive=['decisions','sequence'].includes(body.plan.key);
    let slot=body.stage;
    if(derive){
      check(slot===undefined);
      const origin=attached.get(p,work.parent);
      if(origin)slot={...origin,base:work.parent};
    }
    if(slot===undefined){check(!previous,'Reopen the saved lineup.',409);return;}
    fields(slot,'id','position','base');
    const {id,position,base}=slot;
    const steps=JSON.parse(head(p,id).steps);
    check(Number.isInteger(position)&&position>=1&&position<=steps.length&&(base===null||uuid(base)));
    const code=work.plan.key==='solo'?'@'+work.plan.jobs[0][0]:work.plan.key;
    check(steps[position-1]===code,'This assignment belongs to another step. Save it separately from Workspace.');
    const aligned=retry?previous?.id===id&&previous.position===position&&previous.base===base:
      (last.get(id,position)?.workflow??null)===base;
    check(aligned,'This step changed. Reopen the lineup before saving a new version.',409);
    if(!retry)db.prepare('INSERT INTO lineup_step VALUES (?,?,?,?)').run(work.id,id,position,base);
  }
  function response(p,id,position){
    if(!uuid(id)||!Number.isInteger(position))return;
    head(p,id);
    return responsesFor(id).get(position);
  }
  return {save,history,open,locate,link,response};
}
