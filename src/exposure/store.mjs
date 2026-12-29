import {StudioError} from '../studio-fields.mjs';
import {studyAssignments} from '../workspace/study-store.mjs';
import {styleTeams} from '../workspace/style-teams.mjs';
import {sets,rehearse} from '../set-lab/plan.mjs';
import {drawingHandoff} from './drawing-notes.mjs';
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
    choices,editor:'exposure',optional:['layout'],
    topics:styleTeams.filter(t=>Object.hasOwn(sheets,t.key)||Object.hasOwn(sets,t.key)),
    record:db.prepare('SELECT * FROM exposure_sheet WHERE workflow=?'),
    describe(row){
      const value=JSON.parse(row.settings);
      return Object.hasOwn(value,'settings')&&Array.isArray(value.layout)?value:{settings:value};
    },
    accept({key},body){
      try{
        const validate=Object.hasOwn(sets,key)?rehearse:verify;
        const trial=validate(key,body.settings);
        const {facts,settings}=trial;
        if(!Object.hasOwn(body,'layout'))return {facts,accepted:{settings}};
        if(!Object.hasOwn(sheets,key))throw new Error('Only motion sheets have drawings.');
        const {layout}=body;
        return {facts:drawingHandoff(key,trial,layout).facts,accepted:{settings,layout}};
      }catch(error){throw new StudioError(error.message);}
    },
    remember(id,record,wire){
      // Older studies store just the controls. Wrap only a custom shot
      // so restored controls stay independent of the optional count map.
      const value=record.layout===undefined?record.settings:record;
      db.prepare('INSERT INTO exposure_sheet(workflow,edition,settings,connected) VALUES(?,1,?,?)')
        .run(id,JSON.stringify(value),Number(wire));
    }
  });
}
