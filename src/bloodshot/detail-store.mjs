import {createHash,randomUUID} from 'node:crypto';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {StudioError,required} from '../studio-fields.mjs';

export const detailSchema=`
  CREATE TABLE IF NOT EXISTS playable_detail (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    version_id TEXT NOT NULL REFERENCES library_version(id),
    origin TEXT NOT NULL CHECK(json_valid(origin)),
    track TEXT NOT NULL CHECK(json_valid(track)),
    signature TEXT NOT NULL,
    UNIQUE(project_id,signature)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS detail_edit (
    id TEXT PRIMARY KEY,
    detail_id TEXT NOT NULL REFERENCES playable_detail(id),
    parent TEXT REFERENCES detail_edit(id),
    version INTEGER NOT NULL CHECK(version>=1),
    title TEXT NOT NULL,
    lines TEXT NOT NULL CHECK(json_valid(lines)),
    path TEXT NOT NULL CHECK(json_valid(path)),
    signature TEXT NOT NULL,
    saved TEXT NOT NULL,
    UNIQUE(detail_id,version), UNIQUE(detail_id,signature)
  ) STRICT;
  PRAGMA user_version=259;
`;

const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const stale=()=>new StudioError('The tracked clip changed. Inspect the frame again or keep your local download.',409);
const invalid=()=>new StudioError('Review the title, three lines and position of the target before saving.');
const needPin=()=>new StudioError('Pin the exact playable clip again in the Library.',409);
const line=(s,limit)=>{
  const text=required(s,'Scene text',limit);
  if(!text.isWellFormed()||/[\u0000-\u001f\u007f]/u.test(text))throw invalid();
  return text;
};
const parse=value=>{
  try{return JSON.parse(value)}catch{throw invalid()}
};

// Only the host can supply a match or confidence. The editor can hide a
// position, request the original match or place a correction in pixels.
function draft(body,track){
  const input=parse(body);
  if(!input||!Array.isArray(input.path)||input.path.length!==track.frames)throw invalid();
  if(input.proof!==track.proof)throw stale();
  const {prompt,found,missed}=input.copy??{};
  const path=input.path.map((p,i)=>{
    if(p===null||p===false)return p;
    if(!Array.isArray(p)||p.length!==3)throw invalid();
    const [x,y,source]=p;
    if(!Number.isInteger(x)||x<0||x>=track.width||!Number.isInteger(y)||y<0||y>=track.height||
      !['pin','bridge'].includes(source))throw invalid();
    return [x,y,source];
  });
  if(!path.some((p,i)=>p===false?track.points[i]:p))throw invalid();
  return {title:line(input.title,80),copy:{prompt:line(prompt,140),found:line(found,220),missed:line(missed,220)},path};
}

const select=`SELECT e.id,e.detail_id,e.title,e.version,e.parent,e.saved,e.lines,
  d.origin,d.version_id,v.asset_id, pin.version_id IS NOT NULL AS pinned,
  prev.version AS from_version
  FROM detail_edit e JOIN playable_detail d ON d.id=e.detail_id
  JOIN library_version v ON v.id=d.version_id
  LEFT JOIN project_library_version pin ON pin.project_id=d.project_id AND pin.version_id=v.id
  LEFT JOIN detail_edit prev ON prev.id=e.parent WHERE d.project_id=?`;

export function playableDetails(db,write,project,saveVersion,pinVersion,version){
  function open(p,id){
    const row=db.prepare(select+' AND e.id=?').get(p,id);
    if(!row)throw new StudioError('Playable detail not found.',404);
    return {...row,origin:parse(row.origin),copy:parse(row.lines)};
  }
  function source(p,id){
    const row=open(p,id);
    if(!row.pinned)throw needPin();
    const {track,path}=db.prepare(`SELECT d.track,e.path FROM playable_detail d
      JOIN detail_edit e ON e.detail_id=d.id WHERE e.id=?`).get(id);
    const media=version(row.asset_id,row.version_id);
    const original=parse(track);
    if(media.sha256!==original.digest||media.preview!=='video/mp4'||media.size>24*1024*1024)throw stale();
    return {row,media,track:original,path:parse(path)};
  }
  function record(detail,parent,data){
    const {title,copy,path}=data;
    const signature=hash([parent,data]);
    const prior=db.prepare('SELECT id,version FROM detail_edit WHERE detail_id=? AND signature=?').get(detail,signature);
    if(prior)return prior;
    const id=randomUUID();
    const {next}=db.prepare('SELECT coalesce(max(version),0)+1 AS next FROM detail_edit WHERE detail_id=?').get(detail);
    db.prepare('INSERT INTO detail_edit VALUES (?,?,?,?,?,?,?,?,?)').run(id,detail,parent,next,title,
      JSON.stringify(copy),JSON.stringify(path),signature,new Date().toISOString());
    return {id,version:next};
  }
  return {
    open,source,
    discussion(p,id,token){
      const {row}=source(p,id);
      return discussionFor(db,p,'detail.'+id,row.version,token);
    },
    list(p,detail){
      project(p);
      const filter=detail?' AND d.id=?':' AND e.version=(SELECT max(version) FROM detail_edit WHERE detail_id=d.id)';
      return db.prepare(select+filter+' ORDER BY e.rowid DESC').all(p,...(detail?[detail]:[]))
        .map(row=>({...row,copy:parse(row.lines),origin:parse(row.origin)}));
    },
    async start(files,p,origin,reading,body,check){
      const {movie,...track}=reading;
      const data=draft(body,track);
      const key=hash([origin,track.proof,data]);
      const signature=()=>db.prepare('SELECT id,version_id FROM playable_detail WHERE project_id=? AND signature=?').get(p,key);
      // A lost response may be retried. Reuse only the verified pinned copy.
      function replay(previous){
        const {id}=db.prepare('SELECT id FROM detail_edit WHERE detail_id=? AND version=1').get(previous.id);
        return {id,version:1,versionId:source(p,id).media.id};
      }
      const prior=signature();
      if(prior){
        const saved=replay(prior);
        await files.verify(source(p,saved.id).media);
        check();
        return replay(prior);
      }
      const [result]=await files.retainGeneratedSet([{filename:'playable-detail.mp4',bytes:Buffer.from(movie,'base64')}],([item])=>write(()=>{
        check();
        project(p);
        if(item.sha256!==track.digest||item.preview!=='video/mp4')throw stale();
        const current=signature();
        if(current)return [replay(current)];
        const {versionId}=saveVersion(null,{title:'Playable · '+data.title,label:'f'+track.first+'–'+(track.first+track.frames-1)+' · '+track.fps+' fps',
          tool:origin.kind==='library'&&origin.method==='hold'?'GameBrain · Fixed detail':'GameBrain · Bloodshot',rights:'Private playable excerpt. Check the original picture and sound rights before sharing.'},item);
        pinVersion(p,versionId);
        const detail=randomUUID();
        db.prepare('INSERT INTO playable_detail VALUES (?,?,?,?,?,?)')
          .run(detail,p,versionId,JSON.stringify(origin),JSON.stringify(track),key);
        return [{...record(detail,null,data),versionId}];
      }));
      return result;
    },
    revise(p,id,body){
      return write(()=>{
        const {row,track,path}=source(p,id);
        const data=draft(body,track);
        if(data.title===row.title&&JSON.stringify(data.copy)===row.lines&&JSON.stringify(data.path)===JSON.stringify(path))
          return {id,version:row.version};
        return record(row.detail_id,id,data);
      });
    }
  };
}
