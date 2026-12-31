import {createHash,randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {readFraming} from './framing-spec.mjs';

// One short verified source can support a family of alternate compositions.
// No new timebase, copied playable story or link to a workstation filename.
export const framingSchema=`
  CREATE TABLE IF NOT EXISTS reframe_source (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    version_id TEXT NOT NULL REFERENCES library_version(id),
    origin TEXT NOT NULL CHECK(json_valid(origin)),
    track TEXT NOT NULL CHECK(json_valid(track)),
    signature TEXT NOT NULL,
    UNIQUE(project_id,signature)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS reframe_take (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES reframe_source(id),
    parent TEXT REFERENCES reframe_take(id),
    version INTEGER NOT NULL CHECK(version>=1),
    title TEXT NOT NULL,
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    signature TEXT NOT NULL,
    saved TEXT NOT NULL,
    UNIQUE(source_id,version),
    UNIQUE(source_id,signature)
  ) STRICT;
  PRAGMA user_version=261;
`;

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const changed=()=>new StudioError('Reopen the exact camera take or restore its original clip.',409);
const select=`SELECT t.id,t.title,t.version,t.parent,t.saved,t.source_id,prior.version AS from_version,
  s.version_id,v.asset_id,pin.version_id IS NOT NULL AS pinned,
  json_extract(t.settings,'$.ratio') AS ratio,json_extract(t.settings,'$.camera') AS camera
  FROM reframe_take t JOIN reframe_source s ON t.source_id=s.id
  JOIN library_version v ON s.version_id=v.id
  LEFT JOIN reframe_take prior ON prior.id=t.parent
  LEFT JOIN project_library_version pin ON pin.project_id=s.project_id AND pin.version_id=s.version_id
  WHERE s.project_id=?`;

export function cameraTakes(db,write,project,saveVersion,pinVersion,version){
  function open(p,id){
    const row=db.prepare(select+' AND t.id=?').get(p,id);
    if(!row)throw new StudioError('Camera take not found.',404);
    return row;
  }
  function source(p,id){
    const row=open(p,id);
    if(!row.pinned)throw new StudioError('Pin the exact camera source again in the Library to edit this take.',409);
    const data=db.prepare(`SELECT t.settings,s.track,s.origin FROM reframe_take t
      JOIN reframe_source s ON s.id=t.source_id WHERE t.id=?`).get(id);
    const track=JSON.parse(data.track);
    const media=version(row.asset_id,row.version_id);
    if(track.digest!==media.sha256||media.preview!=='video/mp4'||media.size>24*1024*1024)throw changed();
    return {row,track,media,settings:JSON.parse(data.settings),origin:JSON.parse(data.origin)};
  }
  function record(ref,parent,{title,settings}){
    const signature=hash([parent,title,settings]);
    const prior=db.prepare('SELECT id,version FROM reframe_take WHERE source_id=? AND signature=?').get(ref,signature);
    if(prior)return prior;
    const {next}=db.prepare('SELECT coalesce(max(version),0)+1 AS next FROM reframe_take WHERE source_id=?').get(ref);
    const id=randomUUID();
    db.prepare('INSERT INTO reframe_take VALUES (?,?,?,?,?,?,?,?)').run(id,ref,parent,next,title,
      JSON.stringify(settings),signature,new Date().toISOString());
    return {id,version:next};
  }
  const find=(p,signature)=>db.prepare(`SELECT s.id,t.id AS first FROM reframe_source s JOIN reframe_take t
    ON s.id=t.source_id AND t.version=1 WHERE s.project_id=? AND s.signature=?`).get(p,signature);

  return {
    open,source,
    discussion(p,id,token){
      const {row}=source(p,id);
      return discussionFor(db,p,'framing.'+id,row.version,token);
    },
    list(p,ref){
      project(p);
      const filter=ref?' AND t.source_id=?':' AND t.version=(SELECT max(version) FROM reframe_take WHERE source_id=t.source_id)';
      return db.prepare(select+filter+' ORDER BY t.rowid DESC').all(p,...(ref?[ref]:[]));
    },
    async start(files,p,origin,reading,body,check,sharedMedia){
      const {movie,...track}=reading;
      const draft=readFraming(body,track,true);
      const key=hash([origin,track.proof]);
      const previous=find(p,key);
      if(previous)await files.verify(source(p,previous.first).media);
      else if(sharedMedia)await files.verify(sharedMedia);
      check();
      function create(item){
        return write(()=>{
          check();
          project(p);
          const prior=find(p,key);
          if(prior){
            const {media}=source(p,prior.first);
            if(media.sha256!==track.digest)throw changed();
            return {...record(prior.id,null,draft),versionId:media.id};
          }
          if(!item||item.preview!=='video/mp4'||item.sha256!==track.digest)throw changed();
          let versionId=item.id;
          if(!sharedMedia){
            const saved=saveVersion(null,{title:'Camera source · '+draft.title,label:'f'+track.first+'–'+(track.first+track.frames-1)+' · '+track.fps+' fps',
              tool:'GameBrain · Reframe',credit:'Source version '+origin.id,
              rights:'Private camera source. Check picture and sound permissions before sharing.'},item);
            versionId=saved.versionId;
            pinVersion(p,versionId);
          }
          const id=randomUUID();
          db.prepare('INSERT INTO reframe_source VALUES (?,?,?,?,?,?)').run(id,p,versionId,JSON.stringify(origin),JSON.stringify(track),key);
          return {...record(id,null,draft),versionId};
        });
      }
      if(previous||sharedMedia)return create(sharedMedia);
      const [result]=await files.retainGeneratedSet([{filename:'camera-source.mp4',bytes:Buffer.from(movie,'base64')}],([item])=>[create(item)]);
      return result;
    },
    revise(p,id,body,check){
      return write(()=>{
        check();
        const {row,track,settings}=source(p,id);
        const draft=readFraming(body,track,true);
        if(draft.title===row.title&&JSON.stringify(draft.settings)===JSON.stringify(settings))return {id,version:row.version};
        return record(row.source_id,id,draft);
      });
    }
  };
}
