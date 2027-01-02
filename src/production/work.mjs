import {playable} from '../rule-lab/starter.mjs';
import {editions} from '../rule-lab/play.mjs';
import {choiceMeeting} from './choice-meeting.mjs';
import {offers} from './borrow.mjs';
import {settingsFor} from './work-settings.mjs';
import {playKinds} from './plan.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {inLineup} from '../workspace/lineup-transaction.mjs';

export const pieceWorkSchema=`
  CREATE TABLE IF NOT EXISTS production_work(
    id TEXT PRIMARY KEY,
    output_id TEXT NOT NULL REFERENCES production_output(id),
    project_id TEXT NOT NULL REFERENCES project(id),
    scene TEXT UNIQUE REFERENCES performance_scene(id),
    drawing TEXT UNIQUE REFERENCES cel_version(id),
    level TEXT UNIQUE REFERENCES level_take(id),
    CHECK((scene IS NOT NULL)+(drawing IS NOT NULL)+(level IS NOT NULL)=1)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS production_work_piece ON production_work(output_id);
  PRAGMA user_version=251;
`;

// Version 251 enforced one of three editor FKs in a table-level CHECK.
// Preserve both link identity and the insertion order used for paging and
// Resume. This runs in the Studio migration transaction, before any writers.
export function upgradePieceWork(db){
  const fields=db.prepare('PRAGMA table_info(production_work)').all().map(c=>c.name);
  if(!fields.includes('rules')){
    // Include existing landscape saves on a 277/278 upgrade. A pre-277
    // project can go straight from its three editor columns to all five.
    const copy='rowid,id,output_id,project_id,scene,drawing,level'+(fields.includes('landscape')?',landscape':'');
    db.exec(`
      CREATE TABLE production_work_next(
        id TEXT PRIMARY KEY,
        output_id TEXT NOT NULL REFERENCES production_output(id),
        project_id TEXT NOT NULL REFERENCES project(id),
        scene TEXT UNIQUE REFERENCES performance_scene(id),
        drawing TEXT UNIQUE REFERENCES cel_version(id),
        level TEXT UNIQUE REFERENCES level_take(id),
        landscape TEXT UNIQUE REFERENCES landscape_take(id),
        rules TEXT UNIQUE REFERENCES rule_trial(workflow),
        CHECK((scene IS NOT NULL)+(drawing IS NOT NULL)+(level IS NOT NULL)+(landscape IS NOT NULL)+(rules IS NOT NULL)=1)
      ) STRICT;
      INSERT INTO production_work_next(${copy}) SELECT ${copy} FROM production_work;
      DROP TABLE production_work;
      ALTER TABLE production_work_next RENAME TO production_work;
      CREATE INDEX production_work_piece ON production_work(output_id);
    `);
  }
  db.exec('PRAGMA user_version=279');
}

const ruleSource='SELECT project_id FROM crew_workflow WHERE id=?';
const sources={
  rules:ruleSource,
  landscape:'SELECT project_id FROM landscape_take WHERE id=?',
  scene:'SELECT a.project_id FROM performance_scene s JOIN figure_take a ON a.id=s.take WHERE s.id=?',
  drawing:'SELECT project_id FROM cel_version WHERE id=?',
  level:'SELECT project_id FROM level_take WHERE id=?'
};
const conflict=()=>{throw new StudioError('This version already belongs to a different save. Reopen the piece or save a separate copy.',409)};
const joined=` FROM production_work w JOIN production_output o ON o.id=w.output_id
  JOIN production_plan p ON p.id=o.plan_id`;
const details=`SELECT w.rowid AS place,w.id,w.output_id AS piece,w.project_id AS project,p.version AS planVersion,
  p.id AS plan,p.project_id AS owner,w.scene,w.drawing,w.level,w.landscape,w.rules,cw.definition->>'$.key' AS challenge,s.take,s.number,
  coalesce(json_extract(s.settings,'$.title'),d.name,json_extract(l.settings,'$.title'),g.title) AS title,
  coalesce(d.version,l.version,g.version,cw.version) AS version,l.genre,json_extract(l.settings,'$.route') AS route,
  json_array_length(coalesce(s.settings,g.settings),'$.shots') AS shots,
  (SELECT sum(json_extract(value,'$.frames')) FROM json_each(coalesce(s.settings,g.settings),'$.shots')) AS duration,
  d.frames,d.fps,coalesce(s.created_at,d.created_at,l.created_at,g.created_at,cw.created_at) AS created_at`+
  joined+` LEFT JOIN performance_scene s ON s.id=w.scene
  LEFT JOIN cel_version d ON d.id=w.drawing
  LEFT JOIN level_take l ON l.id=w.level
  LEFT JOIN landscape_take g ON g.id=w.landscape
  LEFT JOIN crew_workflow cw ON cw.id=w.rules AND cw.project_id=w.project_id`;
function describe(row){
  const {id,project,planVersion,piece,level,drawing,scene,landscape,number,version,title,take,created_at}=row;
  if(row.rules){
    const [name,tag,game]=editions[row.challenge];
    return {id,piece,planVersion,project,kind:'rules',versionId:row.rules,label:'Game v'+version,title:name,
      detail:game+' · '+tag,created:created_at,href:'/studio/projects/'+project+'/workspace/'+row.rules+'/play-rules'};
  }
  const path=scene?'/actors/'+take+'/stage/'+scene:drawing?'/cels/'+drawing:landscape?'/landscape/'+landscape:'/levels/'+level;
  const label=scene?'Scene '+number:(drawing?'Drawing':landscape?'Landscape':'Level')+' v'+version;
  const kinds={scroll:'Platformer',voxel:'Voxel',stealth:'Stealth',life:'Life sim',quest:'RPG',shooter:'First person'};
  const detail=landscape&&!row.shots?'Playable landscape':scene||landscape?row.shots+(row.shots===1?' shot':' shots')+' · '+Number((row.duration/24).toFixed(2))+'s':
    drawing?row.frames+' frames · '+row.fps+' fps':
    [kinds[row.genre],row.route].filter(Boolean).join(' · ');
  return {id,piece,planVersion,project,kind:scene?'scene':drawing?'drawing':landscape?'landscape':'level',
    versionId:scene??drawing??level??landscape,label,title:title||label,detail,created:created_at,
    href:'/studio/projects/'+project+path};
}

export function pieceWork(db,write,{row,id,startingPiece,actors,latestId}){
  // A retry may confirm the original link. It can never attach an existing
  // save to a new piece. Both records commit inside the editor transaction.
  function keep(target,kind,payload,save){
    if(kind==='rules'||!Object.hasOwn(sources,kind))throw new Error('Unsupported editor.');
    if(!payload||!Object.hasOwn(payload,'production'))return save(payload);
    const {production,...fields}=payload,key=id(fields.id),piece=id(production);
    return inLineup(db,write,token=>{
      const {selected}=startingPiece(target,piece);
      if(kind==='level'&&!playKinds.includes(selected.kind))
        throw new StudioError('Choose a game or an interactive piece.');
      const lookup=db.prepare(sources[kind]);
      const existing=lookup.get(key);
      if(existing){
        const link=db.prepare('SELECT output_id,project_id FROM production_work WHERE '+kind+'=?').get(key);
        if(existing.project_id!==target||link?.output_id!==piece||link.project_id!==target)conflict();
      }
      const result=save(fields,token);
      if(result.id!==key||lookup.get(key)?.project_id!==target)conflict();
      if(!existing)db.prepare('INSERT INTO production_work(id,output_id,project_id,'+kind+') VALUES(?,?,?,?)')
        .run(randomUUID(),piece,target,key);
      return result;
    });
  }
  // A challenge receives its workflow ID inside the write. The retry
  // key is per project. A repeated POST cannot move or adopt an old game.
  function keepRules(target,piece,request,save,parent=null){
    if(typeof request!=='string'||piece!==null&&typeof piece!=='string')throw new StudioError('Check the game and piece.');
    return inLineup(db,write,token=>{
      if(piece!==null&&parent!==null&&back(target,'rules',parent)?.piece!==piece)conflict();
      if(piece!==null&&!playKinds.includes(startingPiece(target,id(piece)).selected.kind))
        throw new StudioError('Choose a game or an interactive piece.');
      const prior=db.prepare('SELECT id FROM crew_workflow WHERE project_id=? AND request=?').get(target,request);
      const result=save(token);
      if(prior){
        const link=db.prepare('SELECT project_id,output_id FROM production_work WHERE rules=?').get(result.id);
        if(prior.id!==result.id||(link?.output_id??null)!==piece||link&&link.project_id!==target)conflict();
      }else if(piece!==null){
        if(db.prepare(ruleSource).get(result.id)?.project_id!==target)conflict();
        db.prepare('INSERT INTO production_work(id,output_id,project_id,rules) VALUES(?,?,?,?)')
          .run(randomUUID(),piece,target,result.id);
      }
      return result;
    });
  }
  function back(target,kind,key,trial=null,recast=null){
    if(!key)return null;
    if(!Object.hasOwn(sources,kind))throw new Error('Unsupported editor.');
    const item=db.prepare(`SELECT w.output_id AS piece,p.project_id AS owner,p.id AS plan,p.version,
      coalesce(c.project_id,p.project_id) AS target`+joined+
      ' LEFT JOIN production_project c ON c.lineage=o.lineage WHERE w.project_id=? AND w.'+kind+'=?').get(target,key);
    if(recast!==null){
      const reject=()=>{throw new StudioError('Reopen this performance and save from the current production.',404);};
      if(!item||item.target!==target||trial!==null)reject();
      const [piece,link,actor,...extra]=recast.split('.');
      if(!actor||extra.length)reject();
      const chosen=row(item.owner,id(piece));
      const original=resolve(db,item.owner,chosen,id(link));
      if(chosen.plan_id!==latestId(item.owner)||original.project!==target||original[kind]!==key||
        !(kind==='scene'||kind==='level'&&original.genre==='quest'&&playKinds.includes(JSON.parse(chosen.spec).kind)))reject();
      const home=startingPiece(target,piece);
      const {id:take,name,version}=actors.open(target,id(actor));
      return {piece,link:home.link,version:chosen.version,recast:{take,name,version,kind}};
    }
    if(trial!==null){
      const invalid=()=>{throw new StudioError('Open a setting from these two saves on the active piece.',404);};
      if(!item||item.target!==target)invalid();
      const [piece,from,to,setting,...extra]=trial.split('.');
      if(!setting||extra.length)invalid();
      const {comparison,alternatives}=pair(item.owner,piece,from,to);
      const choice=alternatives.find(entry=>entry.id===setting);
      if(!choice||comparison[1].kind!==kind||comparison[1].versionId!==key||comparison[1].project!==target)invalid();
      const {link,selected}=startingPiece(target,piece);
      return {piece,version:selected.version,link,trial:{...choice,link:link+'?compare='+from+'&with='+to+'#compare-saves'}};
    }
    if(!item)return null;
    return {piece:item.target===target?item.piece:null,version:item.version,
      link:'/studio/projects/'+item.owner+'/production/'+item.plan+'/'+item.piece};
  }
  // Resume the actual editor save. A removed piece, a renamed piece and a
  // move into a linked project cannot borrow another project's work.
  function atStart(owner,plan){
    const found=db.prepare(`WITH recent(slot,newest) AS (
      SELECT slot.id,MAX(entry.rowid) FROM production_output slot JOIN production_plan active ON active.id=slot.plan_id
      LEFT JOIN production_project linked ON linked.lineage=slot.lineage
      JOIN production_output prior ON prior.lineage=slot.lineage AND prior.spec->>'$.kind'=slot.spec->>'$.kind'
      JOIN production_plan source ON source.id=prior.plan_id AND source.project_id=active.project_id AND source.version<=active.version
      JOIN production_work entry ON entry.output_id=prior.id AND entry.project_id=coalesce(linked.project_id,active.project_id)
      WHERE slot.spec->>'$.kind' NOT IN ('book','other') AND active.project_id=$owner AND active.id=$plan GROUP BY slot.id
    ) SELECT saved.*,recent.slot FROM recent JOIN (`+details+`) saved ON saved.place=recent.newest ORDER BY recent.newest DESC`).all({owner,plan});
    return new Map(found.map(record=>[record.slot,describe(record)]));
  }
  function list(owner,key,before=null,casting=null){
    const chosen=row(owner,key);
    const filter=' WHERE p.project_id=? AND o.lineage=? AND p.version<=?';
    const params=[owner,chosen.lineage,chosen.version];
    const after=before===null?Number.MAX_SAFE_INTEGER:
      db.prepare('SELECT w.rowid AS place'+joined+filter+' AND w.id=?').get(...params,id(before))?.place;
    if(!after)throw new StudioError('Choose a saved version of this piece.',404);
    // A piece may have moved to another project. Retain earlier versions
    // in history, but only offer casting on work local to this actor.
    const eligible=casting?" AND w.project_id=? AND (w.scene IS NOT NULL OR (? AND l.genre='quest'))":'';
    const args=casting?[casting.project,Number(casting.quests)]:[];
    const rows=db.prepare(details+filter+eligible+' AND w.rowid<? ORDER BY w.rowid DESC LIMIT 25')
      .all(...params,...args,after);
    return {rows:rows.slice(0,24).map(describe),before:rows.length>24?rows[23].id:null,older:before!==null};
  }
  function evidence(owner,chosen,link){
    const saved=describe(resolve(db,owner,chosen,id(link)));
    return summary(saved,controls(db,saved));
  }
  function compare(owner,key,first,second){
    const chosen=row(owner,key);
    return [first,second].map(link=>evidence(owner,chosen,link));
  }
  function source(owner,key,link){
    const found=resolve(db,owner,row(owner,key),id(link));
    return {...describe(found),take:found.take};
  }
  function pair(owner,key,from,to,decision=null,reply=null){
    const selected=row(owner,key);
    const result=savedPair(db,owner,selected,id(from),id(to));
    const meeting=choiceMeeting(db,owner,selected,result,decision,reply);
    return {...result,alternatives:result.available?result.alternatives:[],meeting};
  }
  return {list,atStart,keep,keepRules,back,evidence,compare,source,pair};
}

function resolve(db,owner,chosen,link){
  const found=db.prepare(details+' WHERE p.project_id=? AND o.lineage=? AND p.version<=? AND w.id=?')
    .get(owner,chosen.lineage,chosen.version,link);
  if(!found)throw new StudioError('Choose a saved editor version from this piece.',404);
  return found;
}
function summary(saved,input){
  return {...saved,settings:settingsFor(saved.kind,input),label:saved.title===saved.label?saved.title:saved.title+' · '+saved.label};
}

// Reading a prior decision still works when a piece moves to another project.
// Only an active destination can open a new edit with the borrowed control.
export function savedPair(db,owner,selected,from,to){
  const records=[from,to].map(link=>describe(resolve(db,owner,selected,link)));
  const inputs=records.map(saved=>controls(db,saved));
  const comparison=records.map((saved,i)=>summary(saved,inputs[i]));
  const [a,b]=comparison;
  const alternatives=a.kind!==b.kind||a.id===b.id?[]:offers(b.kind,...inputs);
  return {comparison,alternatives,genre:b.kind==='level'?inputs[1].genre:null,available:b.project===(selected.project??owner)};
}
function controls(db,{kind,project,versionId}){
  if(kind==='rules'){
    const saved=db.prepare(`SELECT w.definition->>'$.key' AS key,r.settings FROM rule_trial r
      JOIN crew_workflow w ON w.id=r.workflow WHERE w.project_id=? AND w.id=?`).get(project,versionId);
    return playable(saved.key,JSON.parse(saved.settings));
  }
  if(kind==='level'){
    const {genre,settings}=db.prepare('SELECT genre,settings FROM level_take WHERE project_id=? AND id=?').get(project,versionId);
    return {genre,data:JSON.parse(settings)};
  }
  const sql=kind==='landscape'?'SELECT settings FROM landscape_take WHERE project_id=? AND id=?':
    kind==='drawing'?'SELECT drawing AS settings FROM cel_version WHERE project_id=? AND id=?':
    'SELECT s.settings FROM performance_scene s JOIN figure_take a ON a.id=s.take WHERE a.project_id=? AND s.id=?';
  return JSON.parse(db.prepare(sql).get(project,versionId).settings);
}
