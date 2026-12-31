import {createHash,randomUUID} from 'node:crypto';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {within} from './detail-window.mjs';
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

export const detailWindowSchema=`
  CREATE TABLE IF NOT EXISTS detail_window (
    edit_id TEXT PRIMARY KEY REFERENCES detail_edit(id),
    first INTEGER NOT NULL CHECK(first>=0),
    last INTEGER NOT NULL CHECK(last>=first AND last<180)
  ) STRICT;
  PRAGMA user_version=260;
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
export function editPositions(input,track){
  // The same proof and pixel rules apply to the playable scene and a film crop.
  if(!input||!Array.isArray(input.path)||input.path.length!==track.frames)throw invalid();
  if(input.proof!==track.proof)throw stale();

  return input.path.map(p=>{
    if(p===null||p===false)return p;
    if(!Array.isArray(p)||p.length!==3)throw invalid();
    const [x,y,source]=p;
    if(!Number.isInteger(x)||x<0||x>=track.width||!Number.isInteger(y)||y<0||y>=track.height||
      !['pin','bridge'].includes(source))throw invalid();
    return [x,y,source];
  });
}

function draft(body,track){
  const input=parse(body);
  const path=editPositions(input,track);
  const {prompt,found,missed}=input.copy??{};
  let span=input.span;
  if(span!==undefined){
    if(!Array.isArray(span)||span.length!==2||!span.every(Number.isInteger)||
      span[0]<0||span[1]<span[0]||span[1]>=track.frames)throw invalid();
    if(span[0]===0&&span[1]===track.frames-1)span=undefined;
  }
  if(!within(path,span).some((p,i)=>p===false?track.points[i]:p))throw invalid();
  return {title:line(input.title,80),copy:{prompt:line(prompt,140),found:line(found,220),missed:line(missed,220)},path,...span&&{span}};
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
    const bounds=db.prepare('SELECT first,last FROM detail_window WHERE edit_id=?').get(id);
    const span=bounds&&[bounds.first,bounds.last];
    const positions=parse(path);
    return {row,media,track:original,path:within(positions,span),positions,span};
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
    if(data.span)db.prepare('INSERT INTO detail_window VALUES (?,?,?)').run(id,...data.span);
    return {id,version:next};
  }
  return {
    open,source,
    discussion(p,id,token){
      const {row}=source(p,id);
      return discussionFor(db,p,'detail.'+id,row.version,token);
    },
    fromTake(p,take){
      const rows=db.prepare(`SELECT e.id,e.title,e.version FROM detail_edit e
        JOIN playable_detail d ON d.id=e.detail_id WHERE d.project_id=? AND json_extract(d.origin,'$.kind')='camera'
        AND json_extract(d.origin,'$.id')=? AND e.version=(SELECT max(version) FROM detail_edit WHERE detail_id=d.id)
        ORDER BY e.rowid DESC`).all(p,take);
      return rows;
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
          tool:origin.kind==='camera'?'GameBrain · Camera take':origin.kind==='library'&&origin.method==='hold'?'GameBrain · Fixed detail':'GameBrain · Bloodshot',rights:'Private playable excerpt. Check the original picture and sound rights before sharing.'},item);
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
        const {row,track,positions,span}=source(p,id);
        const data=draft(body,track);
        if(data.title===row.title&&JSON.stringify(data.copy)===row.lines&&
          JSON.stringify([data.path,data.span])===JSON.stringify([positions,span]))
          return {id,version:row.version};
        return record(row.detail_id,id,data);
      });
    }
  };
}
