import {priceHint,singleLine} from '../quest/replies.mjs';
import {replyContract} from '../quest/reply-roles.mjs';
import {readQuestCast} from '../quest/cast.mjs';
import {questStories,readPin} from '../quest/story.mjs';
import {readPlayHints} from './hint-page.mjs';
import {checkCues,readCues} from './sound-cues.mjs';
import {readActor} from './actor.mjs';
import {lineupWriter} from '../workspace/lineup-transaction.mjs';
import {StudioError} from '../studio-fields.mjs';
import {proposals,validSelection,verifyChoices} from '../figure/proposals.mjs';
import {levelKind,genreOf} from './kinds.mjs';

import {levelColor,chooseColor} from './color.mjs';

export const levelSchema=`
  CREATE TABLE IF NOT EXISTS level_take(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    series TEXT NOT NULL, version INTEGER NOT NULL, previous TEXT REFERENCES level_take(id),
    copied TEXT REFERENCES level_take(id), workflow TEXT REFERENCES crew_workflow(id),
    genre TEXT NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)),
    credits TEXT NOT NULL CHECK(json_valid(credits)), created_at TEXT NOT NULL,
    UNIQUE(series,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS level_project ON level_take(project_id);
  CREATE INDEX IF NOT EXISTS level_workflow ON level_take(workflow);
  CREATE TABLE IF NOT EXISTS level_build(
    take TEXT PRIMARY KEY REFERENCES level_take(id),
    revision_id TEXT UNIQUE NOT NULL REFERENCES revision(id)
  ) STRICT;
  PRAGMA user_version=195;
`;

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
function check(ok,message='Check the level and save again.',status=400){
  if(!ok)throw new StudioError(message,status);
}
const brief="id,version,workflow,genre,settings->>'$.title' AS title,created_at";

export function levelStudio(db,write,project,workflows,insertRevision,cels,takes,storyLab,actors,looks){
  const stories=questStories(db,storyLab);
  function recent(p,workflow){
    return db.prepare(`SELECT ${brief} FROM level_take WHERE project_id=? AND workflow=? ORDER BY rowid DESC LIMIT 6`)
      .all(p,workflow);
  }
  function page(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const items=db.prepare(`SELECT rowid AS seq,${brief} FROM level_take WHERE project_id=? AND rowid<?
      ORDER BY rowid DESC LIMIT 16`).all(p,before??Number.MAX_SAFE_INTEGER);
    return {rows:items.slice(0,15),before:items.length>15?items[14].seq:null};
  }
  function open(p,id){
    check(uuid(id));
    const row=db.prepare('SELECT * FROM level_take WHERE project_id=? AND id=?').get(p,id);
    check(row,'Choose a level in this project.',404);
    const {settings,credits,...record}=row;
    const {id:latest}=db.prepare('SELECT id FROM level_take WHERE project_id=? AND series=? ORDER BY version DESC LIMIT 1')
      .get(p,row.series);
    const {actor=null,sounds,playHints,scenePin,questCast,color,...data}=JSON.parse(settings);
    check(row.genre===genreOf(data),'This version does not match its level format.',409);
    return {...record,latest,credits:JSON.parse(credits),data:levelKind(row.genre).readLevel(data),
      ...(color&&{color:levelColor(looks.open(p,color.id),color.mix)}),
      ...(scenePin&&{scenePin:readPin(row.genre,scenePin)}),
      ...(questCast&&{questCast:readQuestCast(actors,p,row.genre,questCast)}),
      ...(sounds&&{sounds:readCues(row.genre,sounds)}),
      ...(playHints&&{playHints:readPlayHints(row.genre,playHints)}),
      ...(actor!==null&&{actor:readActor(p,row.genre,actor,cels,takes)})};
  }
  function source(p,workflow){
    if(workflow===null)return null;
    check(uuid(workflow));
    const {plan}=workflows.open(p,workflow);
    const replies=plan.key==='npcreply';
    const genre=replies?'quest':plan.key;
    const kind=levelKind(genre);
    check(kind,'Choose a Level Studio workflow.');
    return {id:workflow,genre,title:plan.title,levelTake:plan.levelTake,
      runs:proposals(workflows.details(p,workflow).threads,replies?replyContract:kind.contract)};
  }
  function save(p,payload,token){
    check(payload&&typeof payload==='object'&&!Array.isArray(payload)&&Object.keys(payload).length===6+Number(Object.hasOwn(payload,'actor'))+Number(Object.hasOwn(payload,'sounds'))+Number(Object.hasOwn(payload,'playHints'))+Number(Object.hasOwn(payload,'scenePin'))+Number(Object.hasOwn(payload,'questCast'))+Number(Object.hasOwn(payload,'color')));
    const {id,previous,copied,workflow,data,sources}=payload;
    check(uuid(id)&&(previous===null||uuid(previous))&&(copied===null||previous===null&&uuid(copied))&&
      (workflow===null||uuid(workflow)));
    const genre=genreOf(data);
    const color=Object.hasOwn(payload,'color')?chooseColor(looks,p,payload.color):null;
    const questCast=Object.hasOwn(payload,'questCast')?readQuestCast(actors,p,genre,payload.questCast):null;
    const scenePin=Object.hasOwn(payload,'scenePin')&&payload.scenePin!==null?readPin(genre,payload.scenePin):null;
    if(Object.hasOwn(payload,'scenePin'))check(genre==='quest');
    const playHints=Object.hasOwn(payload,'playHints')?readPlayHints(genre,payload.playHints):[];
    const sounds=Object.hasOwn(payload,'sounds')?readCues(genre,payload.sounds):[];
    // The two RPG crews share four dialogue controls. Each distinct
    // setting can carry only one verified contributor across revisions.
    validSelection(sources,genre==='quest'?28:genre==='voxel'?10:9);
    const actor=Object.hasOwn(payload,'actor')?readActor(p,genre,payload.actor,cels,takes):null;
    let level,settings;
    try{
      level=levelKind(genre).readLevel(data);
      if(sounds.some(r=>r.event==='say-invite'))check(singleLine(level,'invite'),priceHint);
      settings=JSON.stringify({...level,...(actor&&{actor}),...(sounds.length&&{sounds}),...(playHints.length&&{playHints}),...(scenePin&&{scenePin}),...(questCast&&{questCast}),...(color&&{color})});
    }catch(error){throw new StudioError(error.message);}
    return lineupWriter(db,write,token)(()=>{
      project(p);
      const same=db.prepare('SELECT * FROM level_take WHERE id=?').get(id);
      if(same){
        check(same.project_id===p&&same.settings===settings&&same.previous===previous&&same.copied===copied&&
          same.workflow===workflow&&JSON.stringify(JSON.parse(same.credits).map(v=>v.token))===JSON.stringify(sources),
          'This save already belongs to a version.',409);
        return open(p,id);
      }
      const parent=previous||copied?open(p,previous||copied):null;
      if(parent)check(parent.genre===genre);
      if(parent?.color)check(Object.hasOwn(payload,'color'),'Review the level colors before saving again.',409);
      if(parent?.actor)check(Object.hasOwn(payload,'actor'),'Review the player drawing before saving again.',409);
      if(parent?.sounds?.length)check(Object.hasOwn(payload,'sounds'),'Review the game sounds before saving again.',409);
      if(parent?.playHints?.length)check(Object.hasOwn(payload,'playHints'),'Review the action hints before saving again.',409);
      if(parent?.questCast)check(Object.hasOwn(payload,'questCast'),'Review the quest cast before saving again.',409);
      if(parent?.questCast?.keeper)check(Object.hasOwn(payload.questCast??{},'keeper'),'Review the keeper before saving again.',409);
      if(parent?.scenePin)check(Object.hasOwn(payload,'scenePin'),'Review the Story Lab opening before saving again.',409);
      stories.verify(p,scenePin,parent?.scenePin,level.interlude);
      checkCues(db,p,sounds);
      if(previous)check(parent.latest===previous,'A newer version exists. Choose Save as new to keep both.',409);
      const crew=source(p,workflow);
      if(crew)check(crew.genre===genre,'Use settings for the same type of level.');
      // A return from another team can change the workflow only when
      // that invitation was prepared for this exact saved level.
      if(parent?parent.workflow!==workflow:crew?.levelTake)
        check(!!parent&&crew?.levelTake===parent.id,'Reopen the saved level this team worked on.',409);
      const chosen=verifyChoices(crew?.runs??[],parent?.credits??[],sources,genre==='quest'?levelKind(genre).readLevel(data):data);
      db.prepare('INSERT INTO level_take VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,previous?parent.series:id,previous?parent.version+1:1,previous,copied,workflow,genre,
          settings,JSON.stringify(chosen),new Date().toISOString());
      return open(p,id);
    });
  }
  function view(p,id,workflow,genre='scroll'){
    let saved=id?open(p,id):null;
    const crew=source(p,saved?saved.workflow:workflow);
    if(!saved&&crew?.levelTake){
      saved=open(p,crew.levelTake);
      check(saved.genre===crew.genre,'Use the level this team worked on.',409);
    }
    const kind=levelKind(saved?.genre??crew?.genre??genre);
    check(kind);
    return {saved,crew,data:saved?.data??kind.initial,history:page(p)};
  }
  function original(p,revision){
    return !!sourceTake(p,revision);
  }
  function sourceTake(p,revision){
    return db.prepare(`SELECT t.id FROM level_build b JOIN level_take t ON t.id=b.take
      JOIN revision r ON r.id=b.revision_id WHERE t.project_id=? AND r.project_id=t.project_id AND b.revision_id=?`)
      .get(p,revision)?.id??null;
  }
  function built(p,id){
    return db.prepare(`SELECT b.revision_id FROM level_build b JOIN level_take t ON t.id=b.take
      JOIN revision r ON r.id=b.revision_id WHERE t.project_id=? AND r.project_id=t.project_id AND b.take=?`)
      .get(p,id)?.revision_id??null;
  }
  function cuts(p,id){
    return db.prepare(`SELECT r.id,r.label,json_array_length(web.build,'$.cinematic.cues') AS count
      FROM level_build b JOIN level_take t ON t.id=b.take
      JOIN revision r ON r.project_id=t.project_id JOIN revision_web_build web ON web.revision_id=r.id
      WHERE t.project_id=? AND b.take=? AND json_extract(web.build,'$.cinematic.kind')='level'
      AND json_extract(web.build,'$.cinematic.revisionId')=b.revision_id ORDER BY r.rowid DESC LIMIT 12`)
      .all(p,id);
  }
  function build(p,id,label,files){
    return write(()=>{
      const saved=open(p,id);
      check(!built(p,id),'This version has a build. Reopen it from the level.',409);
      const {problem,layout,tryIt}=levelKind(saved.genre);
      const issue=problem(layout(saved.data));
      check(!issue,issue);
      const notes=`Level Studio · v${saved.version}. ${tryIt}`;
      const revision=insertRevision(p,{label,destination:'browser',notes},null,null,files);
      db.prepare('INSERT INTO level_build VALUES(?,?)').run(id,revision);
      return revision;
    });
  }
  return {recent,page,open,save,view,built,original,sourceTake,build,cuts,stories};
}
