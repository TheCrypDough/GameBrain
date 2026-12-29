import {StudioError} from '../studio-fields.mjs';
import {studyAssignments} from '../workspace/study-store.mjs';
import {genreTeams} from '../workspace/genre-teams.mjs';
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
  return studyAssignments(db,write,open,keep,{
    choices,editor:'rules',
    topics:genreTeams,extra:['solution'],accept,
    record:db.prepare('SELECT * FROM rule_trial WHERE workflow=?'),
    describe:row=>({settings:JSON.parse(row.settings),solution:!!row.solution}),
    remember(id,accepted,wire){
      db.prepare('INSERT INTO rule_trial(workflow,edition,settings,connected,solution) VALUES(?,1,?,?,?)')
        .run(id,JSON.stringify(accepted.settings),Number(wire),Number(accepted.solution));
    }
  });
}
