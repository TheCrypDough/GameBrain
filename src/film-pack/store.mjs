import {transfers} from './transfers.mjs';
import {randomUUID} from 'node:crypto';
import {isGameEvent} from '../cinematic-player.mjs';
import {maxCues} from '../game-cinematics.mjs';
import {returnAnchors,returnSounds} from '../transition-cues.mjs';
import {StudioError,required} from '../studio-fields.mjs';
import {verifyCaptions} from '../captions.mjs';

export const sceneSetSchema=`
  CREATE TABLE IF NOT EXISTS film_scene_set(
    id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES project(id),
    series TEXT NOT NULL, number INTEGER NOT NULL CHECK(number>0),
    previous TEXT REFERENCES film_scene_set(id), title TEXT NOT NULL,
    entries TEXT NOT NULL CHECK(json_valid(entries)), created TEXT NOT NULL,
    UNIQUE(series,number)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS film_scene_set_project ON film_scene_set(project,series,number);
  PRAGMA user_version=256;
`;

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const lost=()=>new StudioError('Choose a finished cut or re-pin the exact Library version shown in this scene set.',409);
const playable=type=>type==='video/mp4'||type==='video/webm';

function single(value,field,max){
  const line=required(value,field,max);
  if(!line.isWellFormed()||/\p{Cc}/u.test(line))throw new StudioError('Use a single line for '+field+'.');
  return line;
}

function entries(input,stored=false){
  if(!Array.isArray(input)||!input.length||input.length>maxCues)throw new StudioError('Choose between 1 and '+maxCues+' scenes.');
  const names=new Set();
  return input.map((row,index)=>{
    if(!row||typeof row.source!=='string'||!row.source||row.source.length>201)
      throw new StudioError('Choose a clip for scene '+(index+1)+'.');
    const {source,event,returnCue:cue}=row;
    if(!isGameEvent(event))throw new StudioError('Start event '+(index+1)+' with a letter. Use up to 64 letters, numbers, dots, hyphens or underscores.');
    if(names.has(event))throw new StudioError('Give each scene a different event. '+event+' is already in use.');
    names.add(event);
    const item={source,event};
    if(stored&&index===0&&uuid.test(row.detail))item.detail=row.detail;
    if(stored&&uuid.test(row.discussion?.id)&&['A','B'].includes(row.discussion.choice))
      item.discussion={id:row.discussion.id,choice:row.discussion.choice};
    if(!cue)return item;
    const label=single(cue.label,'the return hint',60);
    const {kind,anchor,sound}=cue;
    if(kind==='landmark'&&returnAnchors.includes(anchor))item.returnCue={kind,label,anchor};
    else if(kind==='sound'&&typeof sound==='string'&&Object.hasOwn(returnSounds,sound))
      item.returnCue={kind,label,sound};
    else throw new StudioError('Choose a position or a sound for the return hint.');
    return item;
  });
}

function selection(kind,id,media,track){
  return [kind,id,media.sha256,track?.sha256??''].join(':');
}

export function sceneSets(db,write,project,content,library,insertRevision){
  function options(p){
    project(p);
    const list=[];
    for(const render of content.renders(p)){
      if(!playable(render.preview?.type))continue;
      const {id,title,durationSeconds,preview,captions}=render;
      list.push({source:selection('render',id,preview,captions),id,kind:'render',title,
        info:(durationSeconds>0?durationSeconds.toFixed(1)+' s · ':'')+new Date(render.created_at).toISOString().slice(0,10),size:preview.size,
        language:captions?.language,url:'/studio/projects/'+p+'/content/renders/'+id+'/preview'});
    }
    for(const pin of library.videoSources(p)){
      const id=pin.version_id;
      list.push({source:selection('pin',id,pin),id,kind:'pin',title:pin.title,
        info:pin.label||'Pinned video',size:pin.size,
        url:'/studio/library/assets/'+pin.asset_id+'/versions/'+id+'/preview'});
    }
    return list;
  }

  // The selection key is a concurrency check only. Always resolve the
  // project-scoped, original media again. Trial mixes never reach this query.
  function resolve(p,key){
    const [kind,id]=key.split(':');
    if(kind==='render'?!/^[a-f0-9]{64}$/u.test(id):!uuid.test(id))throw lost();
    if(kind==='render'){
      const render=content.render(p,id);
      const {preview,captions}=render;
      if(!playable(preview?.type)||selection(kind,id,preview,captions)!==key)throw lost();
      if(captions)verifyCaptions(captions,Math.round(render.durationSeconds*1000));
      return {kind,id,media:preview,type:preview.type,captions,durationSeconds:render.durationSeconds};
    }
    if(kind!=='pin')throw lost();
    const pin=library.videoSource(p,id,{optional:true});
    if(!pin||selection(kind,id,pin)!==key)throw lost();
    const media=library.version(pin.asset_id,id);
    if(!playable(media.preview))throw lost();
    return {kind,media,type:media.preview};
  }

  function get(p,id){
    const row=db.prepare('SELECT * FROM film_scene_set WHERE project=? AND id=?').get(p,id);
    if(!row)throw new StudioError('Scene set not found in this project.',404);
    return {...row,entries:entries(JSON.parse(row.entries),true)};
  }

  function plan(p,previous,fields){
    project(p);
    const parent=previous?get(p,previous):null;
    const title=single(fields?.title,'the scene set title',80);
    const rows=entries(fields?.entries);
    const sources=new Map();
    for(const {source} of rows)if(!sources.has(source))sources.set(source,resolve(p,source));
    return {title,entries:rows,parent,sources};
  }

  function discussions(p,id){
    return db.prepare(`SELECT id,version,definition->>'$.cut.sceneSet.slot' AS slot FROM crew_workflow
      WHERE project_id=? AND definition->>'$.key'='intercut' AND definition->>'$.cut.sceneSet.id'=?
      ORDER BY version DESC`).all(p,id);
  }

  // A playable cut is a scene set with a precise opening and two ordinary
  // scene events. Only the dedicated editor can attach a saved choice.
  function decision(p,id,rows){
    const {media,track,row,path}=library.playable.source(p,id);
    if(rows.length!==3||rows[0].source!==selection('pin',media.id,media)||
      rows.some((entry,i)=>entry.event!==['Choice','Found','Passed'][i]||entry.returnCue))
      throw new StudioError('Reopen the saved choice and its two outcomes.',409);
    const {fps,width,height,points}=track;
    return {fps,width,height,copy:row.copy,points:path.map((item,i)=>{
      const point=item===false?points[i]:item&&{x:item[0],y:item[1]};
      return point?{x:point.x,y:point.y}:null;
    })};
  }

  function choiceDraft(p,id,{title,found,missed}){
    const {media}=library.playable.source(p,id);
    return {title,entries:[{event:'Choice',source:selection('pin',media.id,media)},
      {event:'Found',source:found},{event:'Passed',source:missed}]};
  }

  function save(p,previous,fields,trial,detail){
    return write(()=>{
      const {title,entries:rows,parent}=plan(p,previous,fields);
      if(parent&&parent.entries[0].detail!==detail)throw new StudioError('Use the same choice for a new cut.',409);
      if(detail){
        decision(p,detail,rows);
        rows[0].detail=detail;
      }
      // A private link follows the event and source through a reorder.
      // Names, sources and selections come from a verified version, never from a submitted credit.
      for(const row of rows){
        const prior=parent?.entries.find(old=>old.source===row.source&&old.event===row.event);
        if(prior?.discussion)row.discussion=prior.discussion;
        if(trial&&row.event===trial.event&&parent?.entries[trial.slot]?.source===row.source)
          row.discussion={id:trial.id,choice:trial.choice};
      }
      const text=JSON.stringify(rows);
      const match=db.prepare('SELECT id FROM film_scene_set WHERE project=? AND previous IS ? AND title=? AND entries=? LIMIT 1')
        .get(p,previous,title,text);
      if(match)return match.id;
      const id=randomUUID(),series=parent?.series??id;
      const number=db.prepare('SELECT coalesce(max(number),0)+1 AS n FROM film_scene_set WHERE project=? AND series=?')
        .get(p,series).n;
      db.prepare('INSERT INTO film_scene_set(id,project,series,number,previous,title,entries,created) VALUES(?,?,?,?,?,?,?,?)')
        .run(id,p,series,number,previous,title,text,new Date().toISOString());
      return id;
    });
  }

  function history(p,series){
    if(series)return db.prepare('SELECT id,number,title,created,previous FROM film_scene_set WHERE project=? AND series=? ORDER BY number DESC')
      .all(p,series);
    return db.prepare(`SELECT a.id,a.title,a.number,a.created,json_array_length(a.entries) AS count
      FROM film_scene_set a WHERE a.project=? AND NOT EXISTS
      (SELECT 1 FROM film_scene_set b WHERE b.project=a.project AND b.series=a.series AND b.number>a.number)
      ORDER BY a.rowid DESC`).all(p);
  }
  function cuts(p,detail){
    return db.prepare(`SELECT id,number,title FROM film_scene_set
      WHERE project=? AND json_extract(entries,'$[0].detail')=? ORDER BY rowid DESC`).all(p,detail);
  }

  return {options,get,plan,save,history,discussions,decision,choiceDraft,cuts,...transfers(db,write,library,insertRevision)};
}
