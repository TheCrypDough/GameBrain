import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {inLineup} from '../workspace/lineup-transaction.mjs';
import {prepared,standard} from '../workspace/store.mjs';
import {validSelection,proposals,verifyChoices} from './proposals.mjs';
import {lensCue} from './stage-optics.mjs';
import {scoutBrief} from './stage-scout.mjs';
import {scoutShapes,scoutForms,scoutSetting} from './stage-scout-roles.mjs';
import {finishDiscussion,finishHistory} from './stage-finish-review.mjs';
import {actingDiscussion,actingHistory} from './stage-acting-review.mjs';
import {designShapes,designForms,designSetting,designSettings,designBrief} from './stage-design.mjs';
import {dubShapes,dubForms,dubSetting,dubSettings,dubBrief} from './stage-dialogue.mjs';
import {effectShapes,effectForms,effectSetting,effectSettings,effectBrief} from './stage-effects.mjs';
import {cueLimit} from './stage-cues.mjs';
import {focusMode} from './stage-focus.mjs';
import {cameraShapes,cameraForms,cameraSetting} from './stage-roles.mjs';
import {limitFor,proposal,labelFor} from './stage-options.mjs';
import {moves} from './recipe.mjs';
import {sets,marks} from './stage.mjs';

export const stageCrewSchema=`
  CREATE TABLE IF NOT EXISTS stage_assignment(
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),scene TEXT NOT NULL REFERENCES performance_scene(id),
    shot INTEGER NOT NULL,note TEXT NOT NULL, UNIQUE(scene,shot,note)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS stage_choice(
    scene TEXT PRIMARY KEY REFERENCES performance_scene(id),previous TEXT NOT NULL REFERENCES performance_scene(id),
    workflow TEXT NOT NULL REFERENCES crew_workflow(id), shot INTEGER NOT NULL, credits TEXT NOT NULL CHECK(json_valid(credits))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS stage_choice_workflow ON stage_choice(workflow);
  PRAGMA user_version=193;
`;
// Each scene and reference shot may have independent camera and design
// discussions, even if the creator gives both departments the same note.
export function migrateStageTeams(db){
  if(!db.prepare('PRAGMA table_info(stage_assignment)').all().some(f=>f.name==='team')){
    db.exec(`
      CREATE TABLE stage_team_migration(
        workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),scene TEXT NOT NULL REFERENCES performance_scene(id),
        shot INTEGER NOT NULL,note TEXT NOT NULL,team TEXT NOT NULL CHECK(team IN ('coverage','staging')),
        UNIQUE(scene,shot,note,team)
      ) STRICT;
      INSERT INTO stage_team_migration SELECT workflow,scene,shot,note,'coverage' FROM stage_assignment ORDER BY rowid;
      DROP TABLE stage_assignment;
      ALTER TABLE stage_team_migration RENAME TO stage_assignment;
    `);
  }
  db.exec('PRAGMA user_version=196;');
}

// Keep the original rowids. They determine the order of prior discussions.
export function migrateVoiceTeam(db){rebuildTeams(db,198);}
export function migrateEffectsTeam(db){rebuildTeams(db,201);}
export function migrateScoutTeam(db){rebuildTeams(db,207);}
function rebuildTeams(db,version){
  const types=["'coverage'","'staging'","'dubbing'"];
  if(version>=201)types.push("'soundscape'");
  if(version>=207)types.push("'scouting'");
  db.exec(`
    CREATE TABLE stage_audio_migration(
      workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),scene TEXT NOT NULL REFERENCES performance_scene(id),
      shot INTEGER NOT NULL,note TEXT NOT NULL,team TEXT NOT NULL CHECK(team IN (${types.join(',')})),
      UNIQUE(scene,shot,note,team)
    ) STRICT;
    INSERT INTO stage_audio_migration(rowid,workflow,scene,shot,note,team)
      SELECT rowid,workflow,scene,shot,note,team FROM stage_assignment ORDER BY rowid;
    DROP TABLE stage_assignment;
    ALTER TABLE stage_audio_migration RENAME TO stage_assignment;
    PRAGMA user_version=${version};
  `);
}

const scoutContract={forms:scoutForms,shapes:scoutShapes,setting:scoutSetting};
const soundContract={forms:effectForms,shapes:effectShapes,setting:effectSetting};
const voiceContract={forms:dubForms,shapes:dubShapes,setting:dubSetting};
const designContract={forms:designForms,shapes:designShapes,setting:designSetting};
const contract={forms:cameraForms,shapes:cameraShapes,setting:cameraSetting};
const contracts={coverage:contract,scouting:scoutContract,staging:designContract,dubbing:voiceContract,soundscape:soundContract};
const teams=Object.keys(contracts);
const briefs={coverage:cameraBrief,scouting:scoutBrief,staging:designBrief,dubbing:dubBrief,soundscape:effectBrief};

function check(ok,why='Check this scene, shot and team.',status=400){
  if(!ok)throw new StudioError(why,status);
}
function target(record,index){
  check(Number.isSafeInteger(index)&&index>=0&&index<record.shots.length,'Choose a shot from this scene.');
}
export function cameraBrief(record,index,note){
  const {plan,shots,cast}=record;
  const s=plan.shots[index];
  const describe=(r,i)=>{
    const key=i?'b':'a';
    const avatar=plan[key].avatar;
    const action=avatar?(avatar.motion?'GLB action '+avatar.motion+' '+avatar.speed+'%':'GLB still'):moves[r.data.motion][0];
    return key.toUpperCase()+' '+action+' +'+plan[key].delay+'f '+plan[key].finish;
  };
  const start=shots[index].start;
  return [
    `24 fps. Shot ${index+1}/${shots.length}, starts at frame ${start} from zero. Max ${limitFor(plan,index)}f.`,
    cast.map(describe).join(', ')+(cast.length===1?'. Solo, no B.':'. '+marks[plan.marks]+'.'),
    sets[plan.set]+', '+labelFor('light',plan.light)+' light.',
    s.track?'Blender camera, '+s.frames+'f, '+labelFor('focus',focusMode(s))+'. Keep the move. Focus on faces, timing and light.':
      ['view','size','height','yaw','lens','move','focus','frames'].map(k=>k==='lens'?lensCue(s):labelFor(k,k==='focus'?focusMode(s):s[k])).join(', ')+'.',
    note
  ].filter(Boolean).join(' ');
}

export function stageDirection(db,write,stage,workflows,project){
  function prepare(p,take,id,body,stats){
    const {index,note,team='coverage'}=body??{};
    check(teams.includes(team)&&Object.keys(body??{}).length===2+Number(Object.hasOwn(body??{},'team'))&&typeof note==='string'&&note.isWellFormed()&&note.length<=132&&
      !/\p{Cc}/u.test(note),'Describe the shot in up to 132 characters.');
    return inLineup(db,write,token=>{
      const record=stage.open(p,take,id);
      target(record,index);
      const text=note.trim();
      const prior=db.prepare('SELECT workflow FROM stage_assignment WHERE scene=? AND shot=? AND note=? AND team=?').get(id,index,text,team);
      if(prior)return workflows.open(p,prior.workflow).id;
      if(team==='dubbing'){
        check(record.plan.sound,'Record or choose a line and save the scene before asking the sound team.');
        for(const v of Object.values(record.plan.sound))stage.voice(p,v.version);
      }
      if(team==='soundscape')check((record.plan.cues?.length??0)<cueLimit,'All eight sound cues are in use. Make space in Sound first.');
      if(team==='scouting')check(record.plan.site,'Save a scene in a project landscape before asking the location crew.');
      const brief=briefs[team](record,index,text,stats);
      const plan=prepared(standard(team,brief,project(p).media));
      const workflow=workflows.save(p,{plan,parent:null,request:randomUUID()},token);
      db.prepare('INSERT INTO stage_assignment VALUES(?,?,?,?,?)').run(workflow.id,id,index,text,team);
      return workflow.id;
    });
  }
  // A creator can lock choices or route a field to another seat without
  // changing the film attached to the discussion. A new brief is separate.
  function anchor(p,workflow){
    return db.prepare(`WITH RECURSIVE lineage(id,parent,version,source) AS (
      SELECT id,parent,version,json_remove(definition,'$.locks','$.sequence')
        FROM crew_workflow WHERE project_id=? AND id=?
      UNION ALL
      SELECT w.id,w.parent,w.version,d.source FROM lineage d JOIN crew_workflow w ON w.id=d.parent
        WHERE w.project_id=? AND w.version<d.version AND json_remove(w.definition,'$.locks','$.sequence')=d.source
    )
    SELECT a.scene,a.shot,a.team,s.take,s.number FROM lineage d JOIN stage_assignment a ON a.workflow=d.id
      JOIN performance_scene s ON s.id=a.scene JOIN figure_take t ON t.id=s.take
      WHERE t.project_id=? ORDER BY d.version DESC LIMIT 1`).get(p,workflow,p,p);
  }
  function recent(p,take,id){
    return db.prepare(`SELECT a.workflow,a.shot,a.note,a.team FROM stage_assignment a JOIN crew_workflow w ON w.id=a.workflow
      JOIN performance_scene s ON s.id=a.scene JOIN figure_take t ON t.id=s.take
      WHERE w.project_id=? AND t.project_id=? AND s.take=? AND s.id=? ORDER BY a.rowid DESC LIMIT 12`).all(p,p,take,id);
  }
  function chosen(p,take,id){
    const result=db.prepare(`SELECT c.previous,c.workflow,c.shot,c.credits FROM stage_choice c
      JOIN performance_scene s ON s.id=c.scene JOIN figure_take t ON t.id=s.take
      WHERE t.project_id=? AND s.take=? AND s.id=?`).get(p,take,id);
    return result?{...result,credits:JSON.parse(result.credits)}:null;
  }
  function destination(p,workflow){
    const {id,plan}=workflows.open(p,workflow);
    check(teams.includes(plan.key),'Choose a Film stage crew.',404);
    return {id,team:plan.key,title:plan.title,link:anchor(p,workflow)};
  }
  function desk(p,workflow){
    const link=anchor(p,workflow);
    const key=link?.team??workflows.open(p,workflow).plan.key;
    const dubbing=key==='dubbing',effects=key==='soundscape',scouting=key==='scouting';
    const retained=db.prepare(`SELECT s.take,c.scene,s.number,c.shot FROM stage_choice c
      JOIN performance_scene s ON s.id=c.scene JOIN figure_take t ON t.id=s.take
      WHERE t.project_id=? AND c.workflow=? ORDER BY c.rowid DESC LIMIT 8`).all(p,workflow);
    const candidates=link?[]:db.prepare(`SELECT s.id AS scene,s.number,s.take,t.name,t.version,json_extract(s.settings,'$.title') AS title
      FROM performance_scene s JOIN figure_take t ON t.id=s.take
      WHERE t.project_id=? AND (?=0 OR json_type(s.settings,'$.sound')='object')
        AND (?=0 OR coalesce(json_array_length(s.settings,'$.cues'),0)<?)
        AND (?=0 OR json_type(s.settings,'$.site')='object')
      ORDER BY s.rowid DESC LIMIT 12`).all(p,Number(dubbing),Number(effects),cueLimit,Number(scouting));
    return {link,retained,candidates,dubbing,effects,scouting};
  }
  function open(p,take,id,workflow){
    const current=stage.open(p,take,id);
    const details=workflows.details(p,workflow);
    const team=details.entry.plan.key;
    check(teams.includes(team),'Choose the film crew for this scene.',404);
    const link=anchor(p,workflow);
    check(!link||link.scene===id&&link.take===take,'This crew was asked about a different saved scene.',409);
    if(team==='scouting')check(current.plan.site,'Choose a scene filmed in a project landscape.');
    const runs=proposals(details.threads,contracts[team]);
    return {current,workflow,team,link,brief:details.entry.plan.brief,runs};
  }
  function apply(p,take,scene,workflow,body){
    const {id,index,sources}=body??{};
    check(typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)&&Object.keys(body).length===3);
    validSelection(sources);
    check(sources.length,'Choose a proposal before saving a scene.');
    return inLineup(db,write,token=>{
      const original=chosen(p,take,id);
      if(original){
        check(original.previous===scene&&original.workflow===workflow&&original.shot===index&&
          JSON.stringify(original.credits.map(c=>c.token))===JSON.stringify(sources),
          'Already used. Open the earlier scene or make a new save.',409);
        return id;
      }
      const {current,link,runs,team}=open(p,take,scene,workflow);
      target(current,index);
      check(!link||link.shot===index,'Return to the original shot for these proposals.',409);
      const available=new Map(runs.flatMap(r=>r.people.flatMap(person=>person.settings)).map(o=>[o.token,o]));
      const choices=sources.map(source=>available.get(source));
      check(choices.every(Boolean),'A reply is no longer available. Reopen the team.',409);
      if(team==='soundscape'&&!choices.some(c=>c.control==='noise'))throw new StudioError('Select the sound itself before keeping its timing or level.');
      let plan;
      try{plan=proposal(current,index,choices);}catch(error){throw new StudioError(error.message);}
      const credits=verifyChoices(runs,[],sources,{...plan.shots[index],focus:focusMode(plan.shots[index]),point:plan.site?.point,bearing:plan.site?.bearing,...designSettings(plan,index),...dubSettings(plan,current.plan),...effectSettings(plan,index,current.plan)});
      check(!db.prepare('SELECT 1 FROM performance_scene WHERE id=?').get(id),'Save as a new scene.',409);
      const board=stage.boardFor(p,scene);
      stage.save(p,take,{id,plan,partner:current.cast[1]?.id??null,...(board&&{board:board.key})},token);
      db.prepare('INSERT INTO stage_choice VALUES(?,?,?,?,?)').run(id,scene,workflow,index,JSON.stringify(credits));
      return id;
    });
  }
  return {prepare,recent,chosen,desk,destination,open,apply,
    actingHistory:(p,take,id)=>actingHistory(db,p,take,id),
    acting:(p,subject,token=null)=>actingDiscussion(db,p,subject,token),
    finishHistory:(p,take,id)=>finishHistory(db,p,take,id),
    finishes:(p,subject,token=null)=>finishDiscussion(db,p,subject,token)};
}
