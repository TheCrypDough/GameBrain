import {StudioError} from '../studio-fields.mjs';
import {studyAssignments} from '../workspace/study-store.mjs';
import {styleTeams} from '../workspace/style-teams.mjs';
import {sets,rehearse} from '../set-lab/plan.mjs';
import {sheets,verify} from './sheets.mjs';

export const exposureSchema=`
  CREATE TABLE IF NOT EXISTS exposure_sheet(
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),
    edition INTEGER NOT NULL CHECK(edition=1),
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    connected INTEGER NOT NULL CHECK(connected IN (0,1))
  ) STRICT;
  PRAGMA user_version=222;
`;

export function exposureSheets(db,write,open,keep,choices){
  return studyAssignments(db,write,open,keep,{
    choices,editor:'exposure',
    topics:styleTeams.filter(t=>Object.hasOwn(sheets,t.key)||Object.hasOwn(sets,t.key)),
    record:db.prepare('SELECT * FROM exposure_sheet WHERE workflow=?'),
    describe:row=>({settings:JSON.parse(row.settings)}),
    accept({key},body){
      try{
        const validate=Object.hasOwn(sets,key)?rehearse:verify;
        const {facts,settings}=validate(key,body.settings);
        return {facts,accepted:{settings}};
      }catch(error){throw new StudioError(error.message);}
    },
    remember(id,{settings},wire){
      db.prepare('INSERT INTO exposure_sheet(workflow,edition,settings,connected) VALUES(?,1,?,?)')
        .run(id,JSON.stringify(settings),Number(wire));
    }
  });
}
