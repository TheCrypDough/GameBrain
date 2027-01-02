import {StudioError,required} from '../studio-fields.mjs';
import {lineupWriter} from '../workspace/lineup-transaction.mjs';
import {validSelection,verifyChoices} from '../figure/proposals.mjs';
import {landKind,readLand,readView} from './plan.mjs';
import {castForLand} from './cast.mjs';
import {playerData,playerFrom} from './player.mjs';
import {readMove} from './move-design.mjs';
import {surfaceData} from './surfaces.mjs';
import {landDirection} from './direction.mjs';
import {stageProfile,sameGrade} from '../figure/stage-style.mjs';
import {shotData} from './shots.mjs';
import {landscapeCrew} from './crew.mjs';

export const landscapeSchema=`
  CREATE TABLE IF NOT EXISTS landscape_take(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    series TEXT NOT NULL, version INTEGER NOT NULL,
    previous TEXT REFERENCES landscape_take(id), copied TEXT REFERENCES landscape_take(id),
    workflow TEXT REFERENCES crew_workflow(id), title TEXT NOT NULL,
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    credits TEXT NOT NULL CHECK(json_valid(credits)), created_at TEXT NOT NULL,
    UNIQUE(series,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS landscape_project ON landscape_take(project_id);
  CREATE INDEX IF NOT EXISTS landscape_work ON landscape_take(workflow);
  PRAGMA user_version=203;
`;

export const landscapeBuildSchema=`
  CREATE TABLE IF NOT EXISTS landscape_build(
    take TEXT PRIMARY KEY REFERENCES landscape_take(id),
    revision_id TEXT UNIQUE NOT NULL REFERENCES revision(id)
  ) STRICT;
  PRAGMA user_version=204;
`;

// No marker means the original instant start, including every older build.
export const landscapeOpeningSchema=`
  CREATE TABLE IF NOT EXISTS landscape_opening(
    revision_id TEXT PRIMARY KEY REFERENCES landscape_build(revision_id)
  ) STRICT;
  PRAGMA user_version=276;
`;

// Independent of the opening. Existing builds always use the walking route.
export const landscapeRaceSchema=`
  CREATE TABLE IF NOT EXISTS landscape_race(
    revision_id TEXT PRIMARY KEY REFERENCES landscape_build(revision_id)
  ) STRICT;
  PRAGMA user_version=280;
`;

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
function check(ok,message='Review the landscape settings.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function frameOf(data){
  try{
    const land=readLand(data);
    if(Object.hasOwn(data,'visit'))check(uuid(data.visit),'Choose a saved character visit.');
    const {clock,position}=readView(data);
    if(!position)throw new Error('Choose a camera position.');
    return {kind:landKind,land,frame:{...position,clock},...shotData(data),...surfaceData(data),...landDirection(data),...playerData(data),...(data.visit&&{visit:data.visit})};
  }catch(error){throw new StudioError(error.message);}
}
const labels='id,series,title,version,created_at';

export function landscapeStudio(db,write,project,workflows,insertRevision,looks,actors,visits){
  function history(p,before=null){
    project(p);
    let cursor=Number.MAX_SAFE_INTEGER;
    if(before!==null){
      check(uuid(before));
      const found=db.prepare('SELECT rowid AS n FROM landscape_take WHERE project_id=? AND id=?').get(p,before);
      check(found,'Open the history of this project.',404);
      cursor=found.n;
    }
    const rows=db.prepare(`SELECT ${labels} FROM landscape_take
      WHERE project_id=? AND rowid<? ORDER BY rowid DESC LIMIT 13`).all(p,cursor);
    return {rows:rows.slice(0,12),before:rows.length>12?rows[11].id:null};
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare('SELECT * FROM landscape_take WHERE project_id=? AND id=?').get(p,id);
    check(row,'Open a saved landscape in this project.',404);
    const {settings,credits,...meta}=row;
    const latest=db.prepare('SELECT id FROM landscape_take WHERE project_id=? AND series=? ORDER BY version DESC LIMIT 1').get(p,row.series);
    const file=JSON.parse(settings);
    return {...meta,latest:latest.id,data:frameOf(file),credits:JSON.parse(credits),...(file.camera&&{camera:file.camera})};
  }
  const source=(p,id,key='habitat')=>landscapeCrew(workflows,p,new URLSearchParams({from:id}),key);
  function cameraSetup(input){
    if(!Object.hasOwn(input,'camera'))return;
    const {workflow,choices,sources}=input.camera??{};
    check(uuid(workflow),'Choose a camera team from this project.');
    validSelection(sources,8);
    try{return {workflow,choices:readMove(choices),sources};}
    catch(error){throw new StudioError(error.message);}
  }
  function save(p,input,token){
    check(input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).length===(Object.hasOwn(input,'camera')?8:7));
    const {id,previous,copied,workflow,data,sources}=input;
    check(uuid(id)&&(previous===null||uuid(previous))&&(copied===null||previous===null&&uuid(copied))
      &&(workflow===null||uuid(workflow)));
    const title=required(input.title,'Landscape title',84);
    const state=frameOf(data);
    validSelection(sources,11);
    const camera=cameraSetup(input);
    return lineupWriter(db,write,token)(()=>{
      project(p);
      if(state.visit)visits.open(p,state.visit);
      if(state.player){
        const actual=actors.open(p,state.player.id);
        check(JSON.stringify(playerFrom(actual))===JSON.stringify(state.player),
          'Reopen the saved performance before casting it here.',409);
      }
      if(state.style?.source==='project'){
        const look=looks.open(p,state.style.look);
        check(sameGrade(state.style,stageProfile('project',look)),'Reopen the saved look before applying it to this landscape.');
      }
      const same=db.prepare('SELECT * FROM landscape_take WHERE id=?').get(id);
      if(same){
        const stored=JSON.parse(same.settings);
        const previousSetup=stored.camera;
        delete stored.camera;
        const match=previousSetup?{workflow:previousSetup.workflow,choices:previousSetup.choices,
          sources:previousSetup.credits.map(v=>v.token)}:undefined;
        check(JSON.stringify(camera)===JSON.stringify(match),'These changes need their own version.',409);
        check(same.project_id===p&&same.previous===previous&&same.copied===copied&&same.title===title&&
          same.workflow===workflow&&JSON.stringify(stored)===JSON.stringify(state)&&
          JSON.stringify(JSON.parse(same.credits).map(item=>item.token))===JSON.stringify(sources),
          'These changes need their own version.',409);
        return open(p,id);
      }
      const parent=previous||copied?open(p,previous||copied):null;
      if(previous)check(previous===parent.latest,'A newer version exists. Save a copy to keep your changes.',409);
      if(parent?.workflow)check(workflow!==null,'Keep the link to a landscape workflow.');
      if(parent?.camera)check(camera,'Keep the link to a camera crew.');
      if(camera){
        const {workflow,choices,sources}=camera;
        const moves=source(p,workflow,'flyover');
        const credits=verifyChoices(moves.runs,parent?.camera?.credits??[],sources,choices);
        // Authoritative credits refer to the proposed setup only. Camera marks
        // already in the timeline remain independent and freely editable.
        state.camera={workflow,choices,credits};
      }
      const settings=JSON.stringify(state);
      const crew=workflow?source(p,workflow):null;
      const credits=verifyChoices(crew?.runs??[],parent?.credits??[],sources,state.land);
      db.prepare('INSERT INTO landscape_take VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,previous?parent.series:id,previous?parent.version+1:1,previous,copied,workflow,title,
          settings,JSON.stringify(credits),new Date().toISOString());
      return open(p,id);
    });
  }
  function revisionName(p,version){
    const base='Field trip · v'+version;
    const used=db.prepare('SELECT 1 FROM revision WHERE project_id=? AND label=?');
    let label=base;
    for(let number=2;used.get(p,label);number++)label=base+' ('+number+')';
    return label;
  }
  function view(p,id,query){
    const saved=id?open(p,id):null;
    const actor=query.size===1&&query.has('actor')?query.get('actor'):null;
    if(actor!==null)check(uuid(actor),'Choose a saved performance.',404);
    const visit=query.size===1&&query.has('visit')?query.get('visit'):null;
    const chosen=visit===null?null:visits.open(p,visit);
    const visitId=visit??saved?.data.visit;
    const meetings=visits.recent(p,visitId);
    const playerId=actor??saved?.data.player?.id??(!saved&&chosen?.selection.player);
    const cast=castForLand(actors,p,playerId);
    const proposed=query.size&&actor===null&&visit===null?landscapeCrew(workflows,p,query):null;
    const crew=proposed?.key==='habitat'?proposed:saved?.workflow?source(p,saved.workflow):null;
    const moves=proposed?.key==='flyover'?proposed:saved?.camera?source(p,saved.camera.workflow,'flyover'):null;
    const projectStyle=stageProfile('project',looks.current(p));
    const built=saved?review(p,id):null;
    const suggestion=saved&&!built?revisionName(p,saved.version):null;
    return {saved,built,suggestion,crew,moves,cast,playerId,meetings,visitId,history:history(p),apply:query.get('from'),projectStyle};
  }
  function original(p,revision){
    return Boolean(db.prepare(`SELECT 1 FROM landscape_build b JOIN landscape_take t ON t.id=b.take
      JOIN revision r ON r.id=b.revision_id WHERE t.project_id=? AND r.project_id=t.project_id AND b.revision_id=?`)
      .get(p,revision));
  }
  function review(p,id){
    const row=db.prepare(`SELECT b.revision_id AS id,o.revision_id IS NOT NULL AS opening,
        g.revision_id IS NOT NULL AS race
      FROM landscape_build b JOIN landscape_take t ON t.id=b.take
      JOIN revision r ON r.id=b.revision_id LEFT JOIN landscape_opening o ON o.revision_id=b.revision_id
      LEFT JOIN landscape_race g ON g.revision_id=b.revision_id
      WHERE t.project_id=? AND r.project_id=t.project_id AND t.id=?`).get(p,id);
    return row?{id:row.id,opening:!!row.opening,...(row.race&&{race:true})}:null;
  }
  function built(p,id,opening=null,race=false){
    const prior=review(p,id);
    if(prior&&opening!==null)check(prior.opening===opening&&!!prior.race===race,
      'This version has a different start. Reopen it or save a copy to change how play begins.',409);
    return prior?.id??null;
  }
  function build(p,id,label,files,opening=false,race=false){
    return write(()=>{
      const saved=open(p,id);
      check(!built(p,id),'This landscape version has a build. Reopen the saved version.',409);
      check(!opening||saved.data.shots?.length,'Save camera shots for the opening.',409);
      const start=opening?' Watch or skip the opening to take control.':'';
      const notes=race?`Time trial · v${saved.version}.${start} Hold Go or W. Cross eight gold gates. Return to gate adds two seconds.`:
        `Landscape · v${saved.version}.${start} Walk, swim or fly to three stops. Change lenses to frame a shot.`;
      const revision=insertRevision(p,{label,destination:'browser',notes},null,null,files);
      db.prepare('INSERT INTO landscape_build VALUES(?,?)').run(id,revision);
      if(opening)db.prepare('INSERT INTO landscape_opening VALUES(?)').run(revision);
      if(race)db.prepare('INSERT INTO landscape_race VALUES(?)').run(revision);
      return revision;
    });
  }
  // The route selects the start. A retry can never substitute another
  // start even if both builds have the same user-entered label.
  function forRelease(opening,race=false){
    return {open,built:(p,id)=>built(p,id,opening,race),build:(p,id,label,files)=>build(p,id,label,files,opening,race)};
  }
  return {open,save,history,view,original,built,build,review,forRelease};
}
