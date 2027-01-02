import {randomUUID} from 'node:crypto';
import {worldReadings} from './reading.mjs';
import {StudioError,required} from '../studio-fields.mjs';

export const worldSchema=`
  CREATE TABLE IF NOT EXISTS story_world (
    id TEXT PRIMARY KEY, creator TEXT NOT NULL REFERENCES creator_profile(id),
    latest INTEGER NOT NULL CHECK(latest>0), live INTEGER CHECK(live BETWEEN 1 AND latest),
    guard TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS worlds_by_creator ON story_world(creator);
  CREATE TABLE IF NOT EXISTS story_world_version (
    world TEXT NOT NULL REFERENCES story_world(id), number INTEGER NOT NULL CHECK(number>0),
    title TEXT NOT NULL, invitation TEXT NOT NULL, entries TEXT NOT NULL CHECK(json_valid(entries)),
    created TEXT NOT NULL, PRIMARY KEY (world,number)
  ) STRICT;
  PRAGMA user_version=281;
`;

export const slots=[1,2,3];
const missing=()=>new StudioError('Story world not found.',404);
function text(raw,label,max){
  const value=required(typeof raw==='string'?raw.replaceAll('\r\n','\n'):raw,label,max);
  if(!value.isWellFormed()||/[\x00-\x08\x0b-\x1f\x7f]/u.test(value))throw new StudioError('Remove control characters from '+label+'.');
  return value;
}

export function createWorlds(db,write,creators,catalog,book){
  const readings=worldReadings(db,book);
  // Sharing a world never publishes a project or redirects to a newer edition.
  // Use the same eligibility query as Discover, including its moderation holds.
  const allowed=`SELECT id,title,media,revision,coverAlt FROM (${catalog}) WHERE creator_id=?`;
  const choices=db.prepare(allowed+' ORDER BY title COLLATE NOCASE,id');
  const part=db.prepare(allowed+' AND id=?');
  const page=db.prepare('SELECT * FROM story_world WHERE id=? AND creator=?');
  const version=db.prepare('SELECT * FROM story_world_version WHERE world=? AND number=?');
  const visible=`SELECT w.id,w.creator,v.title,v.invitation,v.entries,c.name,v.number
      FROM story_world w JOIN story_world_version v ON v.world=w.id AND v.number=w.live
      JOIN creator_profile c ON w.creator=c.id
      WHERE NOT EXISTS (SELECT 1 FROM json_each(v.entries) item WHERE NOT EXISTS (
        SELECT 1 FROM (${catalog}) release WHERE release.creator_id=w.creator
          AND release.id=json_extract(item.value,'$.release')))`;
  const published=db.prepare(visible+' AND w.id=?');
  const links=db.prepare(visible+` AND w.creator=? AND (?='' OR EXISTS (
    SELECT 1 FROM json_each(v.entries) item WHERE json_extract(item.value,'$.release')=?))
    ORDER BY v.created DESC,w.id`);
  function get(creator,id){
    const row=page.get(id,creator);
    if(!row)throw missing();
    return row;
  }
  function expand(creator,version){
    const entries=JSON.parse(version.entries).map(item=>({...item,work:part.get(creator,item.release)}));
    return {...version,entries,ready:entries.every(item=>item.work)};
  }
  function requireCurrent(creator,row){
    if(!expand(creator,row).ready)throw new StudioError('A release is no longer current on Discover. Check the selection again.',409);
  }
  function selection(input){
    const selected=[];
    for(const n of slots){
      const id=input['release'+n],note=input['note'+n];
      if(note!=null&&typeof note!=='string')throw new StudioError('Enter one introduction per part.');
      if(n===3&&!id&&!note?.trim())continue;
      const release=required(id,'Release '+n,36);
      if(selected.some(item=>item.release===release))throw new StudioError('Choose a different release for each part.');
      selected.push({release,note:note?.trim()?text(note,'Introduction '+n,180):''});
    }
    return JSON.stringify(selected);
  }
  function change(creator,id,input){
    return write(()=>{
      creators.get(creator);
      const row=id&&get(creator,id);
      if(row&&input.guard!==row.guard)throw new StudioError('This world changed. Reopen it before editing or publishing.',409);
      const guard=randomUUID();
      const editing=input.intent==='save';
      if(editing||(row&&['attach','remove'].includes(input.intent))){
        const {title,invitation,entries}=editing?{
          title:text(input.title,'World title',100),invitation:text(input.invitation,'Invitation',400),entries:selection(input)
        }:version.get(id,row.latest);
        if(input.intent==='remove'&&!readings.source(id,row.latest))throw new StudioError('No reading is attached.');
        requireCurrent(creator,{entries});
        const number=(row?.latest??0)+1;
        if(!row){
          id=randomUUID();
          db.prepare('INSERT INTO story_world(id,creator,latest,guard) VALUES (?,?,?,?)').run(id,creator,number,guard);
        }else db.prepare('UPDATE story_world SET latest=?,guard=? WHERE id=?').run(number,guard,id);
        db.prepare('INSERT INTO story_world_version(world,number,title,invitation,entries,created) VALUES (?,?,?,?,?,?)')
          .run(id,number,title,invitation,entries,new Date().toISOString());
        readings.keep(creator,id,number,input);
        return id;
      }
      if(!row||!['publish','hide'].includes(input.intent))throw new StudioError('Choose a saved world to publish or hide.');
      const live=input.intent==='publish'?row.latest:null;
      if(live){
        if(input.confirm!==String(live))throw new StudioError('Review and confirm the exact version to publish.');
        if(readings.source(id,live)&&input.allowReading!==String(live))
          throw new StudioError('Confirm the reading from this version separately before publishing.');
        requireCurrent(creator,version.get(id,live));
      }
      db.prepare('UPDATE story_world SET live=?,guard=? WHERE id=?').run(live,guard,id);
      return id;
    });
  }
  return {
    change,
    reading(creator,id,edition,revision){
      const row=get(creator,id);
      const saved=version.get(id,row.latest);
      return {row,title:saved.title,...readings.browse(creator,edition,revision)};
    },
    studio(creator,id){
      const profile=creators.get(creator);
      const row=id&&get(creator,id);
      const saved=row&&expand(creator,version.get(id,row.latest));
      if(saved)saved.reading=readings.read(id,row.latest);
      const worlds=db.prepare(`SELECT w.id,w.latest,w.live,v.title FROM story_world w
        JOIN story_world_version v ON w.id=v.world AND w.latest=v.number WHERE w.creator=?
        ORDER BY v.created DESC,w.id`).all(creator);
      const live=new Set(links.all(creator,'','').map(x=>x.id));
      return {profile,worlds,live,choices:choices.all(creator),row,saved};
    },
    public(id){
      const row=published.get(id);
      if(!row)throw missing();
      const current=expand(row.creator,row);
      if(!current.ready)throw missing();
      current.reading=readings.read(id,row.number);
      return current;
    },
    links(creator,release=''){
      return links.all(creator,release,release).map(({id,title})=>({id,title}));
    }
  };
}
