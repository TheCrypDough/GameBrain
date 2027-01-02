import {StudioError,choice} from '../studio-fields.mjs';
import {filmPlan,filmStamp,millis,verifiedFilm} from './film.mjs';
import {forecast,sceneFields,rubric,storyChecks,storyShots} from './scene.mjs';
import {directLocation,locationFor,saveLocation,stageChoices} from './location.mjs';
import {sceneDiscussion} from './scene-discussion.mjs';
import {readScriptSelection} from '../screenplay/shots.mjs';
import {playOrigin,playPath,savePlayOrigin} from '../screenplay/play.mjs';
import {gamesForScene} from '../quest/dependencies.mjs';
import {choiceOrigin,previousChoice} from './continuation.mjs';

export const beatSchema=`
  CREATE TABLE IF NOT EXISTS beat_take (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    story TEXT NOT NULL, version INTEGER NOT NULL, parent TEXT REFERENCES beat_take(id),
    fact TEXT, fact_version INTEGER, content TEXT NOT NULL, created TEXT NOT NULL,
    UNIQUE(story,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS project_beats ON beat_take(project_id,created);
  CREATE TABLE IF NOT EXISTS beat_review (
    id TEXT PRIMARY KEY, take TEXT NOT NULL REFERENCES beat_take(id),
    prior TEXT REFERENCES beat_review(id), decision TEXT NOT NULL CHECK(decision IN ('approve','revise')),
    answers TEXT NOT NULL, note TEXT NOT NULL, created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS beat_decisions ON beat_review(take);
  CREATE TABLE IF NOT EXISTS beat_board (
    take TEXT PRIMARY KEY REFERENCES beat_take(id), review TEXT NOT NULL REFERENCES beat_review(id),
    board TEXT NOT NULL UNIQUE REFERENCES storyboard(id)
  ) STRICT;
  PRAGMA user_version=120;
`;
export const beatFilmSchema=`
  CREATE TABLE IF NOT EXISTS beat_film (
    take TEXT NOT NULL REFERENCES beat_take(id),
    review TEXT PRIMARY KEY REFERENCES beat_review(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    report TEXT NOT NULL CHECK(json_valid(report)),
    created TEXT NOT NULL,
    board_version INTEGER CHECK(board_version=2)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS take_films ON beat_film(take);
  PRAGMA user_version=121;
`;
const now=()=>new Date().toISOString();
const stale=()=>{throw new StudioError('This take or a source decision changed. Reopen it before continuing.',409)};
const missing=()=>{throw new StudioError('Choose a saved take from this project.',404)};
function validId(value){
  if(typeof value!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(value))
    throw new StudioError('Use a saved scene or reopen the form.');
  return value;
}
function exact(fields,keys){
  if(!fields||typeof fields!=='object'||Array.isArray(fields)||Object.keys(fields).some(key=>!keys.includes(key)))
    throw new StudioError('Check the scene fields.');
}
function text(raw,max,name,optional=false){
  if(typeof raw!=='string'||!raw.isWellFormed()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(raw))
    throw new StudioError('Enter plain text for '+name+'.');
  const clean=raw.replace(/\r\n?/gu,'\n').trim();
  if(clean.length>max||!optional&&!clean)throw new StudioError(name+' needs 1–'+max+' characters.');
  return clean;
}
function normalize(scene){
  exact(scene,Object.keys(sceneFields));
  const record={};
  for(const [key,[name,spec]] of Object.entries(sceneFields)){
    const value=scene[key];
    if(typeof spec==='number')record[key]=text(value,spec,name,['secret','forbidden','reminder','clue'].includes(key));
    else if(Array.isArray(spec)){
      if(!Number.isSafeInteger(value)||value<spec[0]||value>spec[1])
        throw new StudioError(name+' must be a whole number from '+spec[0]+' to '+spec[1]+'.');
      record[key]=value;
    }else record[key]=choice(value,spec,name);
  }
  return JSON.stringify(record);
}
const select='SELECT * FROM beat_take WHERE project_id=? AND id=?';
const current='SELECT id FROM beat_take WHERE story=? ORDER BY version DESC LIMIT 1';
const approval='SELECT * FROM beat_review WHERE take=? ORDER BY rowid DESC';
const projectFacts=book=>book.facts.filter(f=>!f.replacedBy&&f.medium==='both'&&f.place.kind==='project');
const sourceOf=fact=>fact?{id:fact.id,version:fact.version,decision:fact.decision,title:fact.title,direction:fact.direction}:null;

export function createStoryLab(db,write,project,bible,boards,library,manuscript){
  const pinFor=id=>db.prepare('SELECT decision,start,end FROM beat_passage WHERE take=?').get(id)??null;
  const samePassage=(a,b)=>a?.decision===b?.decision&&a?.start===b?.start&&a?.end===b?.end;
  function film(p,id){
    const row=db.prepare(`SELECT v.id AS versionId,v.asset_id AS assetId,v.sha256,v.size,f.review,
      f.board_version AS boardVersion,f.report,f.created,p.project_id IS NOT NULL AS pinned
      FROM beat_film f JOIN library_version v ON v.id=f.version_id
      LEFT JOIN project_library_version p ON p.project_id=? AND p.version_id=v.id
      WHERE f.take=? ORDER BY f.rowid DESC LIMIT 1`).get(p,id);
    return row?{...row,pinned:!!row.pinned,report:JSON.parse(row.report)}:null;
  }
  function reference(row){
    if(!row.fact)return {source:null,changed:false};
    const original=bible.read(row.project_id,row.fact_version);
    const source=sourceOf(original.facts.find(f=>f.id===row.fact&&f.version===row.fact_version));
    if(!source)stale();
    const changed=!projectFacts(bible.read(row.project_id)).some(f=>f.id===row.fact&&f.version===row.fact_version);
    return {source,changed};
  }
  function open(p,id){
    const row=db.prepare(select).get(p,validId(id));
    if(!row)missing();
    const {story,version,parent,created}=row;
    const latest=db.prepare(current).get(story).id;
    const before=parent?db.prepare(select).get(p,parent):null;
    const {source,changed}=reference(row);
    const pin=pinFor(id),passage=pin?manuscript.passage(p,pin):null;
    const scene=JSON.parse(row.content),checks=storyChecks(scene);
    const impact=forecast(before?JSON.parse(before.content):null,scene,before&&
      (row.fact!==before.fact||row.fact_version!==before.fact_version));
    const reviews=db.prepare(approval).all(id).map(r=>({...r,answers:JSON.parse(r.answers)}));
    if(before&&!samePassage(pin,pinFor(parent))){
      if(!impact.changed.includes('prose')&&!impact.revisit.includes('prose'))impact.revisit.unshift('prose');
    }
    const status=changed||passage?.changed?'source-changed':!reviews.length?'draft':reviews[0].decision==='approve'?'approved':'revise';
    const board=db.prepare('SELECT board AS id,review FROM beat_board WHERE take=?').get(id);
    return {id,story,version,parent,created,latest,source,passage,scene,status,reviews,checks,impact,location:locationFor(db,id),
      print:film(p,id),board:board?{...board,version:1}:null};
  }
  function list(p){
    project(p);
    return db.prepare(`SELECT id,story,version,created,json_extract(content,'$.title') AS title FROM beat_take t
      WHERE project_id=? AND version=(SELECT max(version) FROM beat_take WHERE story=t.story)
      ORDER BY created DESC,rowid DESC`).all(p);
  }
  // Only offer current approvals with no chapter. A withdrawn chapter or
  // a newer unapproved take must not bring an older choice back into play.
  function reviewedChoices(p){
    project(p);
    return db.prepare(`SELECT id,version,json_extract(content,'$.title') AS title FROM beat_take t
      WHERE project_id=? AND version=(SELECT max(version) FROM beat_take WHERE story=t.story)
        AND (SELECT decision FROM beat_review WHERE take=t.id ORDER BY rowid DESC LIMIT 1)='approve'
      ORDER BY created DESC,rowid DESC`).all(p);
  }
  function independentChoices(p){
    project(p);
    const rows=db.prepare(`SELECT t.id FROM beat_take t WHERE t.project_id=?
      AND NOT EXISTS(SELECT 1 FROM beat_passage WHERE take=t.id)
      AND t.version=(SELECT max(version) FROM beat_take WHERE story=t.story)
      AND (SELECT decision FROM beat_review WHERE take=t.id ORDER BY rowid DESC LIMIT 1)='approve'
      ORDER BY t.rowid DESC`).all(p);
    return rows.flatMap(({id})=>{
      const take=open(p,id);
      if(take.status!=='approved'||take.checks.blocks.length)return [];
      const {title,left,right}=take.scene;
      return [{id,review:take.reviews[0].id,version:take.version,title,left,right}];
    });
  }
  function history(p,key){
    const {story}=open(p,key);
    return db.prepare('SELECT id,version,created FROM beat_take WHERE project_id=? AND story=? ORDER BY version DESC').all(p,story);
  }
  function sources(p){return projectFacts(bible.read(p)).map(sourceOf)}
  function locations(p,selected){project(p);return stageChoices(db,p,selected)}
  function direct(p,key,{id,...selection}){
    const take=open(p,key);
    if(take.status==='source-changed')stale();
    const fact=take.source?{id:take.source.id,version:take.source.version}:null;
    return save(p,{id,parent:key,scene:take.scene,fact},selection);
  }
  function save(p,data,selection,beforeInsert,afterInsert){
    exact(data,['id','parent','fact','scene','passage','after','path']);
    if(data.path!==undefined&&(data.parent!==null||data.after!==undefined||data.passage||data.fact))
      throw new StudioError('Start a separate playable scene for these lines.');
    if(data.after!==undefined&&(data.parent!==null||data.passage||data.fact))
      throw new StudioError('Start a separate proposal after the chosen action.');
    const id=validId(data.id),parent=data.parent===null?null:validId(data.parent);
    const content=normalize(data.scene);
    if(data.fact!==null){
      exact(data.fact,['id','version']);
      validId(data.fact.id);
      if(!Number.isSafeInteger(data.fact.version)||data.fact.version<1)throw new StudioError('Choose a story fact.');
    }
    const fact=data.fact?.id??null,fv=data.fact?.version??null;
    return write(()=>{
      project(p);
      const previous=parent?open(p,parent):null;
      const location=selection?directLocation(library.places.rooms,p,selection):previous?.location??null;
      const script=data.path===undefined?null:readScriptSelection(db,p,data.path);
      const pin=script?.chapter?.pin??data.passage??(parent?pinFor(parent):null);
      const passage=pin===null?null:manuscript.passage(p,pin);
      const prior=db.prepare('SELECT * FROM beat_take WHERE id=?').get(id);
      if(prior){
        if(prior.project_id!==p||prior.parent!==parent||prior.content!==content||prior.fact!==fact||prior.fact_version!==fv||
          previousChoice(db,id)!==(data.after??null)||playPath(db,p,id)!==data.path||
          !samePassage(pin,pinFor(id))||JSON.stringify(location)!==JSON.stringify(locationFor(db,id)))stale();
        return open(p,id);
      }
      const after=data.after===undefined?null:choiceOrigin(open,p,data.after);
      if(fact&&!sources(p).some(f=>f.id===fact&&f.version===fv))stale();
      if(passage?.changed||previous&&previous.passage?.chapter!==passage?.chapter)stale();
      if(previous&&previous.latest!==parent)stale();
      beforeInsert?.();
      const story=previous?.story||id,version=(previous?.version||0)+1;
      db.prepare('INSERT INTO beat_take VALUES (?,?,?,?,?,?,?,?,?)').run(id,p,story,version,parent,fact,fv,content,now());
      if(pin)db.prepare('INSERT INTO beat_passage VALUES(?,?,?,?)').run(id,pin.decision,pin.start,pin.end);
      if(after)db.prepare('INSERT INTO beat_continuation VALUES (?,?,?)').run(id,after.review,after.arm);
      if(script)savePlayOrigin(db,id,script);
      saveLocation(db,id,location);
      afterInsert?.();
      return open(p,id);
    });
  }
  function review(p,key,fields){
    exact(fields,['id','prior','decision','answers','note']);
    const id=validId(fields.id),prior=fields.prior==null?null:validId(fields.prior);
    const decision=choice(fields.decision,{revise:true,approve:true},'review decision');
    exact(fields.answers,Object.keys(rubric));
    const answers={};
    for(const [topic,[name]] of Object.entries(rubric))
      answers[topic]=choice(fields.answers[topic],{holds:true,question:true,exception:true},name);
    const encoded=JSON.stringify(answers);
    const note=text(fields.note,750,'Review note',decision==='approve'&&!Object.values(answers).includes('exception'));
    return write(()=>{
      const take=open(p,key),old=db.prepare('SELECT * FROM beat_review WHERE id=?').get(id);
      if(old){
        if(old.take!==key||old.decision!==decision||old.answers!==encoded||old.note!==note||old.prior!==prior)stale();
        return take;
      }
      if(take.latest!==key||take.status==='source-changed'||(take.reviews[0]?.id??null)!==prior)stale();
      if(decision==='approve'){
        if(Object.values(answers).includes('question'))throw new StudioError('Resolve each open question before approving this take.');
        if(take.checks.blocks.length)throw new StudioError('Resolve the rehearsal issues and save another take first.',409);
      }
      db.prepare('INSERT INTO beat_review VALUES(?,?,?,?,?,?,?)').run(id,key,prior,decision,encoded,note,now());
      return open(p,key);
    });
  }
  function currentApproval(take,review){
    return take.latest===take.id&&take.status==='approved'&&!take.checks.blocks.length&&take.reviews[0]?.id===review;
  }
  function approved(p,key,review){
    const take=open(p,key);
    if(!currentApproval(take,review))stale();
    return take;
  }
  function originalBoard(p,take){
    if(take.board)return take.board;
    if(take.latest!==take.id||take.status!=='approved'||take.checks.blocks.length)stale();
    const {scene}=take;
    const id=boards.fromBeat(p,{title:scene.title,format:'landscape',intent:scene.prose},storyShots(scene,take.location));
    db.prepare('INSERT INTO beat_board VALUES (?,?,?)').run(take.id,take.reviews[0].id,id);
    return open(p,take.id).board;
  }
  function board(p,key){
    return write(()=>originalBoard(p,open(p,key)));
  }
  function print(p,key,review,snapshot,report){
    return write(()=>{
      const take=approved(p,key,review);
      if(take.print?.review===review){
        const {assetId,versionId}=take.print;
        return {assetId,versionId};
      }
      const plan=filmPlan(take.scene,take.location);
      if(!verifiedFilm(plan,snapshot.size,report))stale();
      const pin=library.saveStoryFilm(p,take.scene.title,take.version,snapshot);
      db.prepare('INSERT INTO beat_film VALUES (?,?,?,?,?,NULL)').run(key,review,pin.versionId,JSON.stringify(report),now());
      return pin;
    });
  }
  function place(p,key,review){
    return write(()=>{
      const take=approved(p,key,review),film=take.print;
      if(!film||film.review!==review||!film.pinned)stale();
      const plan=filmPlan(take.scene,take.location);
      if(!plan.canPlace||filmStamp(plan)!==film.report.stamp)
        throw new StudioError('Use the recording editor or give each shot at least three frames.',409);
      const original=originalBoard(p,take);
      if(film.boardVersion)return {id:original.id,version:film.boardVersion};
      const trims=plan.shots.map(s=>({start:millis(s.start),end:millis(s.end)}));
      const version=boards.placeStoryFilm(p,original.id,film.versionId,trims);
      db.prepare('UPDATE beat_film SET board_version=? WHERE review=?').run(version,review);
      return {id:original.id,version};
    });
  }
  function origin(p,board){
    return db.prepare(`SELECT b.take,t.version,b.review FROM beat_board b JOIN beat_take t ON t.id=b.take
      WHERE t.project_id=? AND b.board=?`).get(p,board);
  }
  function related(p){
    const rows=db.prepare(`SELECT t.id,t.fact,t.fact_version,t.version,json_extract(t.content,'$.title') AS title,
      (SELECT decision FROM beat_review WHERE take=t.id ORDER BY rowid DESC LIMIT 1) AS decision
      FROM beat_take t WHERE t.project_id=? AND t.fact IS NOT NULL
      AND t.version=(SELECT max(version) FROM beat_take WHERE story=t.story)
      ORDER BY t.created DESC,t.rowid DESC`).all(p);
    const byFact=new Map();
    for(const row of rows){
      const key=row.fact+'.'+row.fact_version;
      if(!byFact.has(key))byFact.set(key,[]);
      byFact.get(key).push(row);
    }
    return byFact;
  }
  function discussion(p,take,key){
    return sceneDiscussion(db,p,take,key);
  }
  function continuedFrom(p,take){
    const prior=previousChoice(db,take.story);
    return prior?choiceOrigin(open,p,prior,true):null;
  }
  function missionTake(p,mission){
    return db.prepare(`SELECT b.id,b.version FROM creative_discussion d
      JOIN beat_take b ON b.project_id=d.project_id AND 'beat.'||b.id=d.subject AND b.version=d.version
      WHERE d.project_id=? AND d.mission_id=?`).get(p,mission);
  }
  return {games:(p,take)=>gamesForScene(db,p,take),open,save,review,list,reviewedChoices,independentChoices,history,board,sources,origin,related,approved,currentApproval,print,place,locations,direct,discussion,missionTake,continuedFrom,
    scriptOrigin:(p,take)=>playOrigin(db,p,take.story)};
}
