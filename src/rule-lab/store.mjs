import {StudioError} from '../studio-fields.mjs';
import {studyAssignments} from '../workspace/study-store.mjs';
import {genreTeams} from '../workspace/genre-teams.mjs';
import {challenge} from './starter.mjs';
import {inLineup} from '../workspace/lineup-transaction.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {verify} from './checks.mjs';

export const ruleSchema=`
  CREATE TABLE IF NOT EXISTS rule_trial(
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),
    edition INTEGER NOT NULL CHECK(edition=1),
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    connected INTEGER NOT NULL CHECK(connected IN (0,1)),
    solution INTEGER NOT NULL CHECK(solution IN (0,1))
  ) STRICT;
  PRAGMA user_version=219;
`;

function accept({key,role,existing,inputs},body,check){
  check(key==='puzzle'||!body.solution);
  let checked;
  try{checked=verify(key,body.settings);}catch(error){throw new StudioError(error.message);}
  check(checked.ok,'Choose a solvable puzzle that needs at least one move.');
  const facts={...checked.facts};
  if(!body.solution){
    delete facts.solution;
    check(key!=='puzzle'||!inputs.some(r=>r.field==='solution'),
      'This assignment carries a solution from an earlier draft. Remove that input first or explicitly share the solution.',409);
    check(key!=='puzzle'||!existing.some(r=>r.role===role&&r.key==='solution'),
      'This plan already shares the solution. Replace it here or remove the fixed solution first.',409);
  }
  return {facts,accepted:{settings:checked.settings,solution:body.solution}};
}

export function ruleTrials(db,write,open,keep,choices){
  const record=db.prepare('SELECT * FROM rule_trial WHERE workflow=?');
  function remember(id,accepted,wire){
    db.prepare('INSERT INTO rule_trial(workflow,edition,settings,connected,solution) VALUES(?,1,?,?,?)')
      .run(id,JSON.stringify(accepted.settings),Number(wire),Number(accepted.solution));
  }

  // A first game is one private, unsent assignment. Do not manufacture a
  // parent assignment or attach a trial to a request saved by another editor.
  function start(p,{request,key,fields},transaction){
    const team=genreTeams.find(team=>team.key===key);
    if(!team||typeof request!=='string')throw new StudioError('Choose a game.');
    let checked;
    try{checked=challenge(key,fields??null);}catch(error){throw new StudioError(error.message);}
    const {lead,goal,test,jobs}=workflows.get(key);
    const locks=Object.entries(checked.facts).map(([field,value])=>[team.role,field,value]);
    const plan={key,lead,goal,test,jobs,brief:team.ask,keep:locks};
    return inLineup(db,write,token=>{
      const prior=db.prepare('SELECT id FROM crew_workflow WHERE project_id=? AND request=?').get(p,request);
      const {id}=keep(p,{request,parent:null,plan},token);
      if(prior){
        const saved=record.get(id);
        if(!saved||saved.solution||saved.connected||saved.settings!==JSON.stringify(checked.settings))
          throw new StudioError('Open the earlier game before saving a change.',409);
      }else remember(id,{settings:checked.settings,solution:false},false);
      return {id};
    },transaction);
  }
  const trials=studyAssignments(db,write,open,keep,{
    choices,editor:'rules',
    topics:genreTeams,extra:['solution'],accept,
    record,
    describe:row=>({settings:JSON.parse(row.settings),solution:!!row.solution}),
    remember
  });
  return {...trials,start};
}
