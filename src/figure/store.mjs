import {rehearsal,performanceNotes} from './performance-notes.mjs';
import {lineupWriter} from '../workspace/lineup-transaction.mjs';
import {poseTarget,appliedSettings} from './pose-focus.mjs';
import {poseContract,faceContract} from './pose-roles.mjs';
import {proposals,validSelection,verifyChoices} from './proposals.mjs';
import {StudioError} from '../studio-fields.mjs';
import {drapeContract} from './garment-roles.mjs';
import {defaultFigure,fromPortrait,readFigure,draped} from './recipe.mjs';
import {choiceFields} from '../workspace/decisions.mjs';
import {menuHints} from '../workspace/menu-hints.mjs';
import {wardrobeContract} from './wardrobe.mjs';

export const actorCreditSchema=`
  CREATE TABLE IF NOT EXISTS figure_direction(
    take TEXT PRIMARY KEY REFERENCES figure_take(id),
    copied TEXT REFERENCES figure_take(id),
    credits TEXT NOT NULL CHECK(json_valid(credits))
  ) STRICT;
  PRAGMA user_version=186;
`;

export const figureSchema=`
  CREATE TABLE IF NOT EXISTS figure_take(
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    performance TEXT NOT NULL, version INTEGER NOT NULL, previous TEXT REFERENCES figure_take(id),
    design TEXT REFERENCES character_design(id), workflow TEXT REFERENCES crew_workflow(id),
    name TEXT NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)), created_at TEXT NOT NULL,
    UNIQUE(performance,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS figures_by_project ON figure_take(project_id);
  CREATE INDEX IF NOT EXISTS figures_by_workflow ON figure_take(workflow);
  PRAGMA user_version=185;
`;

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(value);
const head='id,performance,version,previous,design,workflow,name,created_at';
function check(ok,message='Check the performance and project.',status=400){
  if(!ok)throw new StudioError(message,status);
}
export function actorStudio(db,write,project,workflows){
  function page(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT rowid AS seq,${head} FROM figure_take
      WHERE project_id=? AND rowid<? ORDER BY rowid DESC LIMIT 21`).all(p,before??Number.MAX_SAFE_INTEGER);
    return {rows:rows.slice(0,20),before:rows.length>20?rows[19].seq:null};
  }
  function source(id){
    const row=db.prepare('SELECT copied,credits FROM figure_direction WHERE take=?').get(id);
    return {copyOf:row?.copied??null,credits:row?JSON.parse(row.credits):[]};
  }
  function recent(p,workflow){
    return db.prepare(`SELECT ${head} FROM figure_take WHERE project_id=? AND workflow=? ORDER BY rowid DESC LIMIT 6`)
      .all(p,workflow);
  }
  function choices(p,workflow){
    if(!workflow)return [];
    const {entry,threads}=workflows.details(p,workflow);
    if(rehearsal(entry.plan))return [];
    if(entry.plan.key==='facekey')return proposals(threads,faceContract);
    if(entry.plan.key==='posecrew')return proposals(threads,poseContract);
    // A character may want somebody else to walk past. Only explicit
    // menu labels in their direction count as controls to compare.
    const plan=entry.plan,fields=choiceFields(plan);
    const hints=plan.castTake?
      menuHints(plan.brief.split('\n').slice(0,-1).join('\n'),fields).filter(hint=>hint.labeled):
      menuHints(plan.brief,fields);
    return proposals(threads,plan.key==='wardrobe'?wardrobeContract:plan.key==='drape'?drapeContract:undefined,hints);
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare(`SELECT ${head},settings FROM figure_take WHERE project_id=? AND id=?`).get(p,id);
    check(row,'Choose a performance in this project.',404);
    const {settings,...info}=row;
    const latest=db.prepare(`SELECT id FROM figure_take WHERE project_id=? AND performance=?
      ORDER BY version DESC LIMIT 1`).get(p,row.performance);
    return {...info,...source(id),data:readFigure(JSON.parse(settings)),latest:latest.id};
  }
  function origin(p,design,workflow){
    let portrait=null,crew=null;
    if(design!==null){
      check(uuid(design));
      const row=db.prepare(`SELECT character_id,card_version,settings FROM character_design
        WHERE project_id=? AND id=?`).get(p,design);
      check(row,'Choose a character design in this project.',404);
      portrait={id:design,card:row.character_id,version:row.card_version,data:fromPortrait(JSON.parse(row.settings))};
    }
    if(workflow!==null){
      const entry=workflows.open(p,workflow),{plan}=entry;
      const acting=rehearsal(plan)==='acting';
      const keying=plan.key==='posecrew'||plan.key==='facekey';
      check(acting||keying||['animate','wardrobe','drape','characters','model','portrait'].includes(plan.key)||
        plan.key==='solo'&&['animator','character-modeler','rigging-specialist','fashion-and-costume-designer'].includes(plan.jobs[0][0]));
      crew={id:workflow,title:plan.title,drape:plan.key==='drape',...(acting&&{rehearsal:true}),canFit:acting||['animate','wardrobe','drape'].includes(plan.key)};
      if(keying){
        const take=plan.poseTake?open(p,plan.poseTake):null;
        crew.focus=take?poseTarget(take.data,plan.poseFrame):poseTarget({...defaultFigure,motion:'still'},48);
        crew.poseTake=take?.id??null;
        if(plan.key==='facekey')crew.focus.face=true;
      }else if(plan.key==='wardrobe'&&plan.castTake){
        crew.castTake=plan.castTake;
        crew.auditionPiece=entry.auditionPiece;
        if(plan.castGuide)crew.guidance={text:plan.castGuide.guidance,topic:plan.castGuide.topic,
          version:plan.castGuide.version,earlier:!!entry.revised};
        crew.canFit=false;
      }
    }
    return {portrait,crew};
  }
  function save(p,body,token){
    check(body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===5+Number(Object.hasOwn(body,'sources'))+Number(Object.hasOwn(body,'copyOf'))+
      Number(Object.hasOwn(body,'fittedFrom'))&&
      uuid(body.id)&&(body.previous===null||uuid(body.previous)));
    const {id,previous,design,workflow,sources=[],fittedFrom=null}=body;
    const copyOf=fittedFrom??body.copyOf??null;
    check(fittedFrom===null||uuid(fittedFrom)&&!Object.hasOwn(body,'copyOf'));
    if(Object.hasOwn(body,'copyOf'))check(body.copyOf===null||uuid(body.copyOf));
    check(copyOf===null||previous===null&&uuid(copyOf));
    validSelection(sources,14);
    let data;
    try{data=readFigure(body.data);}catch(error){throw new StudioError(error.message);}
    const settings=JSON.stringify(data);
    return lineupWriter(db,write,token)(()=>{
      project(p);
      const {crew}=origin(p,design,workflow);
      if(crew?.focus){
        if(!previous&&!body.copyOf)check(fittedFrom===crew.poseTake,'Use the performance this crew reviewed.');
        if(!crew.poseTake)check(design===null,'Start from the neutral pose study.');
      }else if(crew?.castTake){
        if(!previous&&!body.copyOf)check(fittedFrom===crew.castTake,'Use the performance this team directed.');
      }else if(fittedFrom)check(crew?.canFit,'Choose a wardrobe, fabric or animation team.');
      const existing=db.prepare('SELECT * FROM figure_take WHERE id=?').get(id);
      if(existing){
        check(existing.project_id===p&&existing.previous===previous&&existing.workflow===workflow&&
          existing.design===design&&JSON.stringify(readFigure(JSON.parse(existing.settings)))===settings&&
          source(id).copyOf===copyOf&&JSON.stringify(source(id).credits.map(c=>c.token))===JSON.stringify(sources),'This save was already used. Make a separate take.',409);
        return open(p,id);
      }
      const prior=previous===null?null:open(p,previous);
      if(prior){
        check(prior.design===design&&prior.workflow===workflow);
        check(prior.latest===previous,'Someone saved a newer version. Save a separate take to keep both.',409);
      }
      const parent=copyOf?open(p,copyOf):prior;
      if(copyOf)check((fittedFrom!==null||parent.workflow===workflow)&&parent.design===design);
      // A different crew can reuse a saved performance, never the
      // attribution for a different workflow's frame.
      const inherited=(parent?.credits??[]).filter(item=>parent.workflow===workflow||
        !crew?.focus&&!item.control.startsWith('pose.'));
      const chosen=sources.length?verifyChoices(choices(p,workflow),inherited,sources,
        crew?.focus?{...data,...appliedSettings(data,crew.focus)}:data):[];
      check(draped(data.suit)||!chosen.some(c=>c.control==='weave'||c.control==='breeze'),
        'Choose a moving garment to credit fabric weight and crosswind.');
      db.prepare('INSERT INTO figure_take VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,prior?.performance??id,(prior?.version??0)+1,previous,design,workflow,data.name,settings,new Date().toISOString());
      if(chosen.length||copyOf)db.prepare('INSERT INTO figure_direction VALUES (?,?,?)').run(id,copyOf,JSON.stringify(chosen));
      return open(p,id);
    });
  }
  function view(p,id,design,workflow,fittedFrom=null){
    const saved=id?open(p,id):null;
    check(fittedFrom===null||uuid(fittedFrom)&&!id&&design===null&&uuid(workflow));
    if(workflow!==null&&!saved){
      const {plan}=workflows.open(p,workflow);
      if(plan.key==='posecrew'||plan.key==='facekey'){
        check(fittedFrom===null&&design===null,'Open this pose using the original workflow.');
        fittedFrom=plan.poseTake??null;
      }else if(plan.key==='wardrobe'&&plan.castTake){
        check(fittedFrom===null&&design===null,'Open this audition using the original workflow.');
        fittedFrom=plan.castTake;
      }
    }
    const base=fittedFrom?open(p,fittedFrom):null;
    const {portrait,crew}=origin(p,saved?saved.design:base?base.design:design,saved?saved.workflow:workflow);
    if(base)check(crew?.canFit||crew?.poseTake===base.id||crew?.castTake===base.id,'Choose a wardrobe, fabric or animation team.');
    if(crew?.rehearsal){
      crew.notes=performanceNotes(workflows.details(p,crew.id).threads);
      crew.runs=[];
    }else if(crew)crew.runs=choices(p,crew.id);
    const compare=saved?.previous||saved?.copyOf;
    const reference=base??(compare?open(p,compare):null);
    return {saved,portrait,crew,base,reference,history:page(p),
      initial:saved?.data??base?.data??portrait?.data??(crew?.focus?{...defaultFigure,motion:'still'}:defaultFigure)};
  }
  return {page,save,open,view,recent};
}
