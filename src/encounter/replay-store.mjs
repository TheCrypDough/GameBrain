import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {inLineup} from '../workspace/lineup-transaction.mjs';
import {prepared,standard} from '../workspace/store.mjs';
import {record,replay,briefAt,teams,guardProof} from './replay.mjs';
import {testingPlan} from './qa-roles.mjs';
import {teamTrials} from './qa.mjs';
import {labels} from './rules.mjs';

export const replaySchema=`
  CREATE TABLE IF NOT EXISTS encounter_replay(
    id TEXT PRIMARY KEY, take TEXT NOT NULL REFERENCES encounter_take(id),
    number INTEGER NOT NULL, actions TEXT NOT NULL CHECK(json_valid(actions)),
    result TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(take,number)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS encounter_focus(
    run TEXT NOT NULL REFERENCES encounter_replay(id),
    tick INTEGER NOT NULL, team TEXT NOT NULL, workflow TEXT NOT NULL UNIQUE REFERENCES crew_workflow(id),
    PRIMARY KEY(run,tick,team)
  ) STRICT;
  PRAGMA user_version=190;
`;
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
function check(ok,message='Check the recorded run.',status=400){
  if(!ok)throw new StudioError(message,status);
}

export function playtestReplays(db,write,project,battles,workflows){
  const byId=db.prepare(`SELECT r.* FROM encounter_replay r JOIN encounter_take t ON t.id=r.take
    WHERE t.project_id=? AND t.id=? AND r.id=?`);
  function open(p,take,id){
    check(uuid(id));
    const row=byId.get(p,take,id);
    check(row,'Open a replay from this encounter.',404);
    const game=battles.open(p,take);
    const {actions,...summary}=row;
    const data=record(JSON.parse(actions));
    const run=replay(game.data,data);
    const reviews=db.prepare(`SELECT f.tick,f.team,f.workflow FROM encounter_focus f
      JOIN crew_workflow w ON w.id=f.workflow WHERE f.run=? AND w.project_id=?
      ORDER BY f.rowid DESC LIMIT 24`).all(id,p);
    return {summary,data,game,run,reviews};
  }
  function history(p,take,before=Number.MAX_SAFE_INTEGER){
    check(uuid(take)&&Number.isSafeInteger(before)&&before>0);
    const list=db.prepare(`SELECT r.id,r.number,r.result,r.created FROM encounter_replay r
      JOIN encounter_take t ON t.id=r.take WHERE t.project_id=? AND t.id=? AND r.number<?
      ORDER BY r.number DESC LIMIT 11`).all(p,take,before);
    return {rows:list.slice(0,10),before:list.length===11?list[9].number:null};
  }
  function save(p,take,body){
    const {id,data}=body??{};
    check(uuid(id)&&Object.keys(body).length===2);
    return write(()=>{
      const game=battles.open(p,take);
      let actions,final;
      try{
        actions=JSON.stringify(record(data));
        final=replay(game.data,data).frames.at(-1);
      }catch{throw new StudioError('Check the ticks, move order and end of the recording.');}
      const previous=db.prepare('SELECT take,actions FROM encounter_replay WHERE id=?').get(id);
      if(previous){
        check(previous.take===take&&previous.actions===actions,'This replay was already used. Reopen the previous recording.',409);
        return id;
      }
      const number=db.prepare('SELECT coalesce(max(number),0)+1 AS n FROM encounter_replay WHERE take=?').get(take).n;
      const result=`${labels[final.phase]} · ${final.points}/${game.data.goal} counters · ${(data.last/60).toFixed(2)} s`;
      db.prepare('INSERT INTO encounter_replay VALUES(?,?,?,?,?,?)').run(id,take,number,actions,result,new Date().toISOString());
      return id;
    });
  }
  // Derive the brief from the recorded controls again inside the write. No
  // client-authored cues, file paths, actor names or chat leave this surface.
  function prepare(p,take,id,body){
    const {tick,team}=body??{};
    check(Number.isSafeInteger(tick)&&tick>=0&&typeof team==='string'&&Object.hasOwn(teams,team)&&
      Object.keys(body).length===2);
    return inLineup(db,write,transaction=>{
      const {game,run}=open(p,take,id);
      check(tick<=run.last,'Choose a moment inside the run.');
      const prior=db.prepare('SELECT workflow FROM encounter_focus WHERE run=? AND tick=? AND team=?').get(id,tick,team);
      if(prior)return workflows.open(p,prior.workflow).id;
      const brief=briefAt(game.data,run,tick,team);
      const plan=prepared(standard(team,brief,project(p).media));
      const workflow=workflows.save(p,{plan:team==='debug'?testingPlan(plan):plan,parent:null,request:randomUUID()},transaction);
      db.prepare('INSERT INTO encounter_focus VALUES(?,?,?,?)').run(id,tick,team,workflow.id);
      return workflow.id;
    });
  }
  function focus(p,workflow,details){
    // Protected fields and connected handoffs are new workflow versions.
    // Follow only the same project and the same underlying brief and jobs.
    // A changed assignment, request or target breaks the association.
    const row=db.prepare(`WITH RECURSIVE lineage(id,parent,version,source) AS (
      SELECT id,parent,version,json_remove(definition,'$.locks','$.sequence')
        FROM crew_workflow WHERE project_id=? AND id=?
      UNION ALL
      SELECT w.id,w.parent,w.version,d.source FROM lineage d JOIN crew_workflow w ON w.id=d.parent
        WHERE w.project_id=? AND w.version<d.version AND json_remove(w.definition,'$.locks','$.sequence')=d.source
    )
    SELECT f.tick,f.run,r.number,r.take FROM lineage d JOIN encounter_focus f ON f.workflow=d.id
      JOIN encounter_replay r ON r.id=f.run JOIN encounter_take t ON t.id=r.take
      WHERE t.project_id=? ORDER BY d.version DESC LIMIT 1`).get(p,workflow,p,p);
    if(!row)return null;
    const {game,run}=open(p,row.take,row.run);
    const trials=details?.entry.id===workflow?teamTrials(game,run,row.tick,details):null;
    return {...row,proof:guardProof(game.data,run,row.tick).text,trials};
  }
  return {save,open,history,prepare,focus};
}
